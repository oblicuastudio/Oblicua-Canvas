/**
 * Servidor de sincronización para Node y Docker: un puerto HTTP que atiende la API (`http.ts`)
 * y acepta WebSockets del protocolo Loro (`hub.ts`).
 *
 * Variables de entorno:
 *   PORT               puerto (8787 por defecto)
 *   OBLICUA_SYNC_SECRET  secreto para firmar los tokens; obligatorio salvo con NODE_ENV=development
 *   OBLICUA_SYNC_DATA    carpeta donde se guardan las salas (./data por defecto)
 *   OBLICUA_SYNC_ORIGIN  origen permitido por CORS (* por defecto)
 *   OBLICUA_EDITOR_URL   dirección del editor, para las capturas del MCP (necesita Chromium)
 *   OBLICUA_WEB_CAPTURE  0 para no importar páginas web (necesita Chromium de Playwright)
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { MAX_MESSAGE_SIZE, type Permission } from 'loro-protocol';
import { type RawData, WebSocket, WebSocketServer } from 'ws';
import type { AccountStore, UserStore } from './accounts.ts';
import { FileAccountStore, FileUserStore } from './accounts-file.ts';
import { createHttpHandler } from './http.ts';
import { type HubLogger, RoomHub } from './hub.ts';
import { authorizeMcp, hubRoom, isMcpPath, MCP_CORS_HEADERS, serveMcp } from './mcp.ts';
import { createScreenshot } from './screenshot.ts';
import type { Storage } from './storage.ts';
import { FileStorage } from './storage-file.ts';
import { verifyToken } from './tokens.ts';
import { createWebCapture, launchChromium } from './web-capture.ts';
import type { WebCapture } from './web-capture-types.ts';

export interface ServerOptions {
  /** Secreto con el que se firman y verifican los tokens. */
  secret: string;
  storage: Storage;
  /** Puerto; 0 elige uno libre. */
  port?: number;
  host?: string;
  /** Origen permitido por CORS. */
  allowedOrigin?: string;
  saveIntervalMs?: number;
  idleUnloadMs?: number;
  logger?: HubLogger;
  /** Captura de páginas web para importarlas (H37). */
  webCapture?: WebCapture;
  /** Cuentas y sus archivos (ADR 0055 y 0057). */
  accounts?: { store: AccountStore; users: UserStore };
  /** Dirección del editor, para que los agentes pidan capturas (ADR 0085). */
  editorUrl?: string;
}

export interface RunningServer {
  port: number;
  /** URL base HTTP, por ejemplo `http://127.0.0.1:8787`. */
  httpUrl: string;
  /** URL del WebSocket para el cliente de Loro. */
  wsUrl: string;
  hub: RoomHub;
  /** Cierra las conexiones, guarda todas las salas y libera el puerto. */
  close(): Promise<void>;
}

/** Lo más grande que llega por HTTP es una miniatura de la cuenta (hasta 120 KiB). */
const MAX_HTTP_BODY_BYTES = 192 * 1024;
const HEARTBEAT_MS = 30_000;
/** El cliente parte lo grande en fragmentos; un mensaje legítimo cabe en MAX_MESSAGE_SIZE más la cabecera. */
const MAX_WS_PAYLOAD = MAX_MESSAGE_SIZE + 64 * 1024;

const decoder = new TextDecoder();

function toBytes(data: RawData): Uint8Array {
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data));
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/** Lee el cuerpo de la petición con un tope; `null` si lo supera. */
function readBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | null> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_HTTP_BODY_BYTES) {
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () =>
      resolveBody(size > MAX_HTTP_BODY_BYTES ? null : new Uint8Array(Buffer.concat(chunks))),
    );
    req.on('error', reject);
  });
}

async function toFetchRequest(req: IncomingMessage): Promise<Request | null> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  const url = `http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`;
  const method = req.method ?? 'GET';
  if (method === 'GET' || method === 'HEAD') return new Request(url, { method, headers });
  const body = await readBody(req);
  if (body === null) return null;
  return new Request(url, { method, headers, body: body.length > 0 ? body : null });
}

async function sendFetchResponse(res: ServerResponse, response: Response): Promise<void> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    headers[name] = value;
  });
  res.writeHead(response.status, headers);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** Levanta el servidor y devuelve cómo apagarlo. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const logger = options.logger ?? console;
  const authenticate = async (roomId: string, _crdt: string, auth: Uint8Array) => {
    const payload = await verifyToken(options.secret, decoder.decode(auth));
    return payload !== null && payload.roomId === roomId ? payload.permission : null;
  };
  const hub = new RoomHub({
    storage: options.storage,
    authenticate: (roomId, crdt, auth): Promise<Permission | null> =>
      authenticate(roomId, crdt, auth),
    logger,
    ...(options.saveIntervalMs === undefined ? {} : { saveIntervalMs: options.saveIntervalMs }),
    ...(options.idleUnloadMs === undefined ? {} : { idleUnloadMs: options.idleUnloadMs }),
  });
  const api = createHttpHandler({
    secret: options.secret,
    ...(options.allowedOrigin === undefined ? {} : { allowedOrigin: options.allowedOrigin }),
    ...(options.webCapture === undefined ? {} : { webCapture: options.webCapture }),
    ...(options.accounts === undefined ? {} : { accounts: options.accounts }),
  });

  // MCP de Oblicua Canvas (ADR 0071): el token del enlace dice la sala y el permiso. El motor
  // de auto-layout se carga la primera vez que un agente edita (ADR 0072).
  const layoutEngine = async () => (await import('@oblicua-canvas/layout')).loadLayoutEngine();
  const takeScreenshot = options.editorUrl
    ? createScreenshot({
        launch: launchChromium,
        editorUrl: options.editorUrl,
        secret: options.secret,
      })
    : undefined;
  const mcp = async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
    }
    const access = await authorizeMcp(request, options.secret);
    if (access instanceof Response) return access;
    return serveMcp(request, access, hubRoom(hub, access.roomId, layoutEngine, takeScreenshot));
  };

  const server: Server = createServer((req, res) => {
    void (async () => {
      try {
        const request = await toFetchRequest(req);
        if (request === null) {
          res
            .writeHead(413, { 'Content-Type': 'application/json' })
            .end('{"error":"Cuerpo demasiado grande"}');
          return;
        }
        const response = isMcpPath(new URL(request.url).pathname)
          ? await mcp(request)
          : await api(request);
        if (response === undefined) {
          res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"No existe"}');
          return;
        }
        await sendFetchResponse(res, response);
      } catch (error) {
        logger.error('Error en la API HTTP:', error);
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end('{"error":"Error interno"}');
      }
    })();
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD });
  server.on('upgrade', (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws: WebSocket) => {
    const handlers = hub.connect({
      send: (data) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(data);
      },
      close: (code, reason) => ws.close(code, reason),
    });
    let alive = true;
    ws.on('pong', () => {
      alive = true;
    });
    const heartbeat = setInterval(() => {
      if (!alive) {
        ws.terminate();
        return;
      }
      alive = false;
      ws.ping();
    }, HEARTBEAT_MS);
    ws.on('message', (data, isBinary) => {
      const bytes = toBytes(data);
      handlers.message(isBinary ? bytes : decoder.decode(bytes));
    });
    ws.on('error', (error) => logger.warn('Error de WebSocket:', error));
    ws.on('close', () => {
      clearInterval(heartbeat);
      handlers.closed();
    });
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(options.port ?? 0, options.host, () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });
  const address = server.address() as AddressInfo;
  const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  const displayHost = host === '0.0.0.0' || host === '[::]' ? 'localhost' : host;

  let closing: Promise<void> | undefined;
  return {
    port: address.port,
    httpUrl: `http://${displayHost}:${address.port}`,
    wsUrl: `ws://${displayHost}:${address.port}`,
    hub,
    close: () => {
      closing ??= (async () => {
        const httpClosed = new Promise<void>((done) => server.close(() => done()));
        await hub.close();
        for (const ws of wss.clients) ws.terminate();
        await new Promise<void>((done) => wss.close(() => done()));
        server.closeAllConnections();
        await httpClosed;
      })();
      return closing;
    },
  };
}

export interface Config {
  port: number;
  secret: string;
  dataDir: string;
  allowedOrigin?: string;
  editorUrl?: string;
  /** Importar páginas web; en desarrollo, también de la propia máquina y redes privadas. */
  webCapture: false | { allowPrivate: boolean };
}

const DEV_SECRET = 'oblicua-canvas-desarrollo-no-usar-en-produccion';

/** Lee la configuración del entorno. Lanza un error si falta el secreto fuera de desarrollo. */
export function readConfig(env: Record<string, string | undefined>): Config {
  const development = env.NODE_ENV === 'development';
  const secret = env.OBLICUA_SYNC_SECRET?.trim() || (development ? DEV_SECRET : '');
  if (secret === '') {
    throw new Error(
      'Falta OBLICUA_SYNC_SECRET: es el secreto con el que se firman los enlaces. ' +
        'Definilo, o usá NODE_ENV=development para desarrollar con uno de prueba.',
    );
  }
  const port = env.PORT === undefined || env.PORT === '' ? 8787 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT inválido: ${env.PORT}`);
  }
  return {
    port,
    secret,
    dataDir: resolve(env.OBLICUA_SYNC_DATA || './data'),
    ...(env.OBLICUA_SYNC_ORIGIN ? { allowedOrigin: env.OBLICUA_SYNC_ORIGIN } : {}),
    ...(env.OBLICUA_EDITOR_URL ? { editorUrl: env.OBLICUA_EDITOR_URL } : {}),
    webCapture: env.OBLICUA_WEB_CAPTURE === '0' ? false : { allowPrivate: development },
  };
}

async function main(): Promise<void> {
  const config = readConfig(process.env);
  if (config.secret === DEV_SECRET) {
    console.warn('Usando el secreto de desarrollo: los enlaces no son seguros.');
  } else if (config.secret.length < 16) {
    console.warn('OBLICUA_SYNC_SECRET es corto; conviene usar al menos 32 caracteres aleatorios.');
  }
  const server = await startServer({
    secret: config.secret,
    storage: new FileStorage(config.dataDir),
    port: config.port,
    ...(config.allowedOrigin === undefined ? {} : { allowedOrigin: config.allowedOrigin }),
    ...(config.editorUrl === undefined ? {} : { editorUrl: config.editorUrl }),
    ...(config.webCapture ? { webCapture: createWebCapture(config.webCapture) } : {}),
    accounts: {
      store: new FileAccountStore(join(config.dataDir, 'cuentas')),
      users: new FileUserStore(join(config.dataDir, 'usuarios')),
    },
  });
  console.warn(`Oblicua Canvas sync escuchando en ${server.httpUrl} (datos en ${config.dataDir})`);

  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.warn(`${signal}: guardando las salas y cerrando...`);
    const forced = setTimeout(() => process.exit(1), 10_000);
    forced.unref();
    server.close().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error('No se pudo cerrar limpiamente:', error);
        process.exit(1);
      },
    );
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
