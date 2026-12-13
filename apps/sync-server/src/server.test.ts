/**
 * Pruebas de integración: el servidor de Node real con el cliente oficial (`loro-websocket`),
 * por WebSocket de verdad en un puerto libre.
 */
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseOblicua } from '@oblicua-canvas/format';
import { fileFromLoro, loroFromFile } from '@oblicua-canvas/sync';
import { LoroAdaptor, LoroEphemeralAdaptor } from 'loro-adaptors/loro';
import { EphemeralStore, LoroDoc } from 'loro-crdt';
import { CrdtType, decode, encode, MessageType } from 'loro-protocol';
import { LoroWebsocketClient, type LoroWebsocketClientRoom } from 'loro-websocket';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { type RunningServer, readConfig, startServer } from './node.ts';
import { MemoryStorage, type Storage } from './storage.ts';
import { FileStorage } from './storage-file.ts';

const SECRET = 'secreto-de-prueba';
const quiet = { warn: () => {}, error: () => {} };

beforeAll(() => {
  // El cliente de Loro usa el WebSocket global; en las pruebas es el de `ws`.
  (globalThis as { WebSocket: unknown }).WebSocket = WebSocket;
});

const servers: RunningServer[] = [];
const clients: LoroWebsocketClient[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.destroy();
  await Promise.all(servers.splice(0).map((server) => server.close()));
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function start(
  storage: Storage = new MemoryStorage(),
  idleUnloadMs?: number,
): Promise<RunningServer> {
  const server = await startServer({
    secret: SECRET,
    storage,
    port: 0,
    host: '127.0.0.1',
    logger: quiet,
    saveIntervalMs: 50,
    ...(idleUnloadMs === undefined ? {} : { idleUnloadMs }),
  });
  servers.push(server);
  return server;
}

async function post(server: RunningServer, path: string, body?: unknown, token?: string) {
  const response = await fetch(`${server.httpUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as Record<string, string> };
}

async function createRoom(server: RunningServer): Promise<{ roomId: string; token: string }> {
  const { body } = await post(server, '/api/rooms');
  return { roomId: body.roomId as string, token: body.token as string };
}

async function createLink(
  server: RunningServer,
  room: { roomId: string; token: string },
  permission: 'read' | 'write',
): Promise<string> {
  const { body } = await post(
    server,
    `/api/rooms/${room.roomId}/links`,
    { permission },
    room.token,
  );
  return body.token as string;
}

async function connect(server: RunningServer): Promise<LoroWebsocketClient> {
  const client = new LoroWebsocketClient({ url: server.wsUrl, disablePing: true });
  clients.push(client);
  await client.waitConnected();
  return client;
}

const auth = (token: string) => new TextEncoder().encode(token);

async function joinRoom(
  server: RunningServer,
  roomId: string,
  token: string,
  doc: LoroDoc = new LoroDoc(),
  onUpdateError?: (code: number) => void,
): Promise<{ doc: LoroDoc; room: LoroWebsocketClientRoom }> {
  const client = await connect(server);
  const adaptor = new LoroAdaptor(doc, {
    ...(onUpdateError === undefined
      ? {}
      : { onUpdateError: (_updates, code) => onUpdateError(code) }),
  });
  const room = await client.join({ roomId, crdtAdaptor: adaptor, auth: auth(token) });
  await room.waitForReachingServerVersion();
  return { doc, room };
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) throw new Error('Se agotó la espera');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function edit(doc: LoroDoc, key: string, value: string): void {
  doc.getMap('datos').set(key, value);
  doc.commit();
}

const read = (doc: LoroDoc, key: string) => doc.getMap('datos').get(key);

describe('servidor de sincronización', () => {
  it('converge entre dos clientes de la misma sala', async () => {
    const server = await start();
    const room = await createRoom(server);
    const a = await joinRoom(server, room.roomId, room.token);
    const b = await joinRoom(server, room.roomId, await createLink(server, room, 'write'));

    edit(a.doc, 'titulo', 'Hola');
    await waitFor(() => read(b.doc, 'titulo') === 'Hola');

    edit(b.doc, 'autor', 'Ana');
    await waitFor(() => read(a.doc, 'autor') === 'Ana');
    expect(a.doc.toJSON()).toEqual(b.doc.toJSON());
  });

  it('el que llega después recibe lo que ya estaba en la sala', async () => {
    const server = await start();
    const room = await createRoom(server);
    const a = await joinRoom(server, room.roomId, room.token);
    edit(a.doc, 'titulo', 'Hola');
    // Cuando el segundo cliente ve el cambio, el servidor ya lo aplicó.
    const b = await joinRoom(server, room.roomId, room.token);
    await waitFor(() => read(b.doc, 'titulo') === 'Hola');
  });

  it('un cliente de solo lectura recibe pero sus cambios se rechazan', async () => {
    const server = await start();
    const room = await createRoom(server);
    const readToken = await createLink(server, room, 'read');
    const writer = await joinRoom(server, room.roomId, room.token);
    const errors: number[] = [];
    const reader = await joinRoom(server, room.roomId, readToken, new LoroDoc(), (code) =>
      errors.push(code),
    );

    edit(writer.doc, 'titulo', 'Hola');
    await waitFor(() => read(reader.doc, 'titulo') === 'Hola');

    edit(reader.doc, 'intruso', 'no debería pasar');
    await waitFor(() => errors.length > 0);
    expect(errors[0]).toBe(3);

    await sleep(100);
    expect(read(writer.doc, 'intruso')).toBeUndefined();
    // Tampoco quedó en el servidor: un cliente nuevo no lo recibe.
    const fresh = await joinRoom(server, room.roomId, readToken);
    await waitFor(() => read(fresh.doc, 'titulo') === 'Hola');
    expect(read(fresh.doc, 'intruso')).toBeUndefined();
  });

  it('rechaza un token inválido, vencido o de otra sala', async () => {
    const server = await start();
    const room = await createRoom(server);
    const other = await createRoom(server);

    const attempt = async (roomId: string, token: string) => {
      const client = await connect(server);
      await client.join({
        roomId,
        crdtAdaptor: new LoroAdaptor(new LoroDoc()),
        auth: auth(token),
      });
    };
    await expect(attempt(room.roomId, 'basura')).rejects.toThrow();
    await expect(attempt(room.roomId, other.token)).rejects.toThrow();
    await expect(attempt(room.roomId, '')).rejects.toThrow();
  });

  it('guarda al irse el último miembro y recupera el estado tras reiniciar', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'oblicua-canvas-sync-'));
    tempDirs.push(dir);

    const first = await start(new FileStorage(dir));
    const room = await createRoom(first);
    const a = await joinRoom(first, room.roomId, room.token);
    const watcher = await joinRoom(first, room.roomId, room.token);
    edit(a.doc, 'titulo', 'Persistido');
    await waitFor(() => read(watcher.doc, 'titulo') === 'Persistido');
    await first.close();
    expect(await readdir(dir)).toHaveLength(1);

    const second = await start(new FileStorage(dir));
    const again = await joinRoom(second, room.roomId, room.token);
    await waitFor(() => read(again.doc, 'titulo') === 'Persistido');
  });

  it('guarda por intervalo aunque nadie se vaya', async () => {
    const storage = new MemoryStorage();
    const server = await start(storage);
    const room = await createRoom(server);
    const a = await joinRoom(server, room.roomId, room.token);
    edit(a.doc, 'titulo', 'Hola');
    const watcher = await joinRoom(server, room.roomId, room.token);
    await waitFor(() => read(watcher.doc, 'titulo') === 'Hola');
    expect(server.hub.loadedRooms).toBeGreaterThan(0);
    await waitFor(async () => (await storage.load(room.roomId, CrdtType.Loro)) !== null);
  });

  it('la sala sin miembros se guarda y se descarga de memoria', async () => {
    const storage = new MemoryStorage();
    const server = await start(storage, 0);
    const room = await createRoom(server);
    const a = await joinRoom(server, room.roomId, room.token);
    const watcher = await joinRoom(server, room.roomId, room.token);
    edit(a.doc, 'titulo', 'Hola');
    await waitFor(() => read(watcher.doc, 'titulo') === 'Hola');

    for (const client of clients.splice(0)) client.destroy();
    await waitFor(() => server.hub.loadedRooms === 0);
    expect(await storage.load(room.roomId, CrdtType.Loro)).not.toBeNull();

    // Se vuelve a cargar desde el almacenamiento.
    const back = await joinRoom(server, room.roomId, room.token);
    await waitFor(() => read(back.doc, 'titulo') === 'Hola');
  });

  it('retransmite la presencia (sala efímera) entre clientes, sin guardarla', async () => {
    const storage = new MemoryStorage();
    const server = await start(storage);
    const room = await createRoom(server);

    const joinPresence = async (token: string) => {
      const store = new EphemeralStore(30_000);
      const client = await connect(server);
      await client.join({
        roomId: room.roomId,
        crdtAdaptor: new LoroEphemeralAdaptor(store),
        auth: auth(token),
      });
      return store;
    };
    const a = await joinPresence(room.token);
    const b = await joinPresence(room.token);
    a.set('cursor-a', { x: 10, y: 20 });
    await waitFor(() => b.get('cursor-a') !== undefined);
    expect(b.get('cursor-a')).toEqual({ x: 10, y: 20 });

    b.set('cursor-b', { x: 1, y: 2 });
    await waitFor(() => a.get('cursor-b') !== undefined);

    // Quien llega después recibe la presencia vigente.
    const c = await joinPresence(room.token);
    await waitFor(() => c.get('cursor-a') !== undefined && c.get('cursor-b') !== undefined);

    expect(await storage.load(room.roomId, CrdtType.LoroEphemeralStore)).toBeNull();

    // Quien solo ve también manda su presencia (su cursor se ve, como en Figma).
    const viewer = await joinPresence(await createLink(server, room, 'read'));
    viewer.set('cursor-v', { x: 5, y: 5 });
    await waitFor(() => a.get('cursor-v') !== undefined);
  });

  it('quien se desconecta desaparece de la presencia de los demás enseguida', async () => {
    const server = await start();
    const room = await createRoom(server);
    const join = async () => {
      const store = new EphemeralStore(60_000);
      const client = await connect(server);
      await client.join({
        roomId: room.roomId,
        crdtAdaptor: new LoroEphemeralAdaptor(store),
        auth: auth(room.token),
      });
      return { store, client };
    };
    const ana = await join();
    const beto = await join();
    beto.store.set('beto', { name: 'Beto' });
    await waitFor(() => ana.store.get('beto') !== undefined);

    // Se corta sin avisar (no borra su clave): el servidor la borra por él.
    beto.client.destroy();
    await waitFor(() => ana.store.get('beto') === undefined);

    // Y quien llega después tampoco la ve.
    const carla = await join();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(carla.store.get('beto')).toBeUndefined();
  });

  it('parte en fragmentos los documentos grandes, de ida y de vuelta', async () => {
    const server = await start();
    const room = await createRoom(server);
    const a = await joinRoom(server, room.roomId, room.token);
    const watcher = await joinRoom(server, room.roomId, room.token);

    let big = '';
    while (big.length < 700_000) big += Math.random().toString(36).slice(2);
    a.doc.getText('texto').insert(0, big);
    a.doc.commit();
    await waitFor(() => watcher.doc.getText('texto').length === big.length, 15_000);
    expect(watcher.doc.getText('texto').toString()).toBe(big);

    // El snapshot completo supera el tamaño de un mensaje: el que llega lo recibe en fragmentos.
    const late = await joinRoom(server, room.roomId, room.token);
    await waitFor(() => late.doc.getText('texto').length === big.length, 15_000);
    expect(late.doc.getText('texto').toString()).toBe(big);
  });

  it('responde al latido de texto y cierra ante un mensaje que no es del protocolo', async () => {
    const server = await start();
    const socket = new WebSocket(server.wsUrl);
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    const text = new Promise<string>((resolve) =>
      socket.once('message', (data, isBinary) => resolve(isBinary ? 'binario' : data.toString())),
    );
    socket.send('ping');
    expect(await text).toBe('pong');

    const closed = new Promise<number>((resolve) => socket.once('close', (code) => resolve(code)));
    socket.send(new Uint8Array([1, 2, 3, 4, 5]));
    expect(await closed).toBe(1002);
  });

  it('rechaza una actualización inválida sin tumbar la sala', async () => {
    const server = await start();
    const room = await createRoom(server);
    const socket = new WebSocket(server.wsUrl);
    await new Promise((resolve) => socket.once('open', resolve));
    const messages: ReturnType<typeof decode>[] = [];
    socket.on('message', (data: Buffer, isBinary) => {
      if (isBinary) messages.push(decode(new Uint8Array(data)));
    });

    socket.send(
      encode({
        type: MessageType.JoinRequest,
        crdt: CrdtType.Loro,
        roomId: room.roomId,
        auth: auth(room.token),
        version: new Uint8Array(),
      }),
    );
    await waitFor(() => messages.some((m) => m.type === MessageType.JoinResponseOk));

    socket.send(
      encode({
        type: MessageType.DocUpdate,
        crdt: CrdtType.Loro,
        roomId: room.roomId,
        updates: [new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9])],
        batchId: '0x0102030405060708',
      }),
    );
    await waitFor(() => messages.some((m) => m.type === MessageType.Ack));
    const ack = messages.find((m) => m.type === MessageType.Ack);
    expect(ack).toMatchObject({ status: 4 });
    expect(socket.readyState).toBe(WebSocket.OPEN);

    // Una actualización a una sala a la que no se unió tampoco se acepta.
    socket.send(
      encode({
        type: MessageType.DocUpdate,
        crdt: CrdtType.Loro,
        roomId: 'otra-sala',
        updates: [new LoroDoc().export({ mode: 'snapshot' })],
        batchId: '0x0807060504030201',
      }),
    );
    await waitFor(() => messages.filter((m) => m.type === MessageType.Ack).length === 2);
    expect(messages.filter((m) => m.type === MessageType.Ack)[1]).toMatchObject({ status: 3 });
    socket.close();
  });
});

describe('MCP (ADR 0071)', () => {
  async function mcp(
    server: RunningServer,
    body: unknown,
    options: { token?: string; inPath?: string; method?: string } = {},
  ) {
    const path = options.inPath === undefined ? '/mcp' : `/mcp/${options.inPath}`;
    return fetch(`${server.httpUrl}${path}`, {
      method: options.method ?? 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(options.token === undefined ? {} : { Authorization: `Bearer ${options.token}` }),
      },
      ...(options.method === 'GET'
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
  }

  const callTool = (name: string) => ({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: {} },
  });

  it('lee el documento vivo de la sala con el token de un enlace', async () => {
    const server = await start();
    const room = await createRoom(server);
    const reader = await createLink(server, room, 'read');

    const empty = (await (
      await mcp(server, callTool('get_document'), { token: reader })
    ).json()) as {
      result: { isError: boolean; content: { text: string }[] };
    };
    expect(empty.result.isError).toBe(true);
    expect(empty.result.content[0]?.text).toContain('todavía no tiene un documento');

    const raw: unknown = JSON.parse(
      await readFile(
        new URL('../../../packages/format/fixtures/demo.ocanvas.json', import.meta.url),
        'utf8',
      ),
    );
    const parsed = parseOblicua(raw);
    if (!parsed.ok) throw new Error('El ejemplo no es válido');
    await joinRoom(server, room.roomId, room.token, loroFromFile(parsed.file));

    const init = await mcp(
      server,
      { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { token: reader },
    );
    expect(init.status).toBe(200);
    expect(init.headers.get('Content-Type')).toContain('application/json');
    expect(
      ((await init.json()) as { result: { protocolVersion: string } }).result.protocolVersion,
    ).toBe('2025-06-18');

    // El token también puede ir en la ruta (conectores que no dejan poner cabeceras).
    const document = (await (
      await mcp(server, callTool('get_document'), { inPath: encodeURIComponent(reader) })
    ).json()) as { result: { content: { text: string }[] } };
    expect(document.result.content[0]?.text).toContain('"Tarjetas" [demo-pagina-tarjetas]');
  });

  it('lo que crea el agente llega en vivo a quien tiene la sala abierta', async () => {
    const server = await start();
    const room = await createRoom(server);
    const raw: unknown = JSON.parse(
      await readFile(
        new URL('../../../packages/format/fixtures/demo.ocanvas.json', import.meta.url),
        'utf8',
      ),
    );
    const parsed = parseOblicua(raw);
    if (!parsed.ok) throw new Error('El ejemplo no es válido');
    const viewer = await joinRoom(server, room.roomId, room.token, loroFromFile(parsed.file));
    const presence = new EphemeralStore(30_000);
    await (await connect(server)).join({
      roomId: room.roomId,
      crdtAdaptor: new LoroEphemeralAdaptor(presence),
      auth: auth(room.token),
    });

    const create = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'create_nodes',
        arguments: {
          nodes: [
            {
              type: 'frame',
              name: 'Hecho por el agente',
              layout: { mode: 'vertical', padding: 16, gap: 8 },
              children: [{ type: 'text', text: 'Hola' }],
            },
          ],
        },
      },
    };
    const response = (await (await mcp(server, create, { token: room.token })).json()) as {
      result: { isError?: boolean; content: { text: string }[] };
    };
    expect(response.result.isError).toBeUndefined();
    const names = () =>
      fileFromLoro(viewer.doc).document.children[0]?.children.map((node) => node.name) ?? [];
    await waitFor(() => names().includes('Hecho por el agente'));
    // El agente aparece en la presencia de la sala, con lo que creó elegido.
    await waitFor(() => presence.get('oblicua-canvas:agente-mcp') !== undefined);
    expect(presence.get('oblicua-canvas:agente-mcp')).toMatchObject({ name: 'Agente IA (MCP)' });

    // Con un enlace de solo ver, no.
    const reader = await createLink(server, room, 'read');
    const denied = (await (await mcp(server, create, { token: reader })).json()) as {
      result: { isError: boolean };
    };
    expect(denied.result.isError).toBe(true);
    expect(names().filter((name) => name === 'Hecho por el agente')).toHaveLength(1);
  });

  it('pide el token, responde 202 a las notificaciones y rechaza lo que no es un POST de JSON', async () => {
    const server = await start();
    const room = await createRoom(server);
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };

    const missing = await mcp(server, ping);
    expect(missing.status).toBe(401);
    expect(missing.headers.get('WWW-Authenticate')).toContain('Bearer');
    expect((await mcp(server, ping, { token: 'v1.falso.token' })).status).toBe(401);

    const notification = await mcp(
      server,
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { token: room.token },
    );
    expect(notification.status).toBe(202);
    expect((await mcp(server, null, { token: room.token, method: 'GET' })).status).toBe(405);
    expect((await mcp(server, '{no es json', { token: room.token })).status).toBe(400);
    const preflight = await fetch(`${server.httpUrl}/mcp`, { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('MCP-Protocol-Version');
  });
});

describe('configuración', () => {
  it('exige el secreto salvo en desarrollo', () => {
    expect(() => readConfig({})).toThrow(/OBLICUA_SYNC_SECRET/);
    expect(() => readConfig({ NODE_ENV: 'production' })).toThrow(/OBLICUA_SYNC_SECRET/);
    expect(readConfig({ NODE_ENV: 'development' }).secret).not.toBe('');
    expect(readConfig({ OBLICUA_SYNC_SECRET: 'abc' }).secret).toBe('abc');
  });

  it('usa valores por defecto y valida el puerto', () => {
    const config = readConfig({ OBLICUA_SYNC_SECRET: 'abc' });
    expect(config.port).toBe(8787);
    expect(config.dataDir.endsWith('data')).toBe(true);
    expect(config.allowedOrigin).toBeUndefined();
    expect(
      readConfig({
        OBLICUA_SYNC_SECRET: 'abc',
        PORT: '9000',
        OBLICUA_SYNC_ORIGIN: 'https://x.com',
      }),
    ).toMatchObject({ port: 9000, allowedOrigin: 'https://x.com' });
    expect(() => readConfig({ OBLICUA_SYNC_SECRET: 'abc', PORT: 'hola' })).toThrow(/PORT/);
  });
});
