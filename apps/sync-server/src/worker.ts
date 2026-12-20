/**
 * Servidor de sincronización para Cloudflare Workers.
 *
 * El Worker atiende la API HTTP (`http.ts`) y manda cada WebSocket a un Durable Object según la
 * sala: `idFromName(roomId)` hace que todos los que abren la misma sala lleguen a la misma
 * instancia, que la guarda en su `state.storage`. Dentro del objeto corre el mismo `RoomHub`
 * que en Node.
 *
 * El cliente tiene que agregar la sala a la URL: `wss://host/?room=<roomId>`. Los tokens se
 * verifican al unirse, igual que en Node.
 *
 * Publicado en Cloudflare (ADR 0054). Las cuentas usan otro Durable Object, uno por persona
 * (`OblicuaAccount`, H38).
 */
import {
  type AccountFile,
  type AccountProject,
  type AccountStore,
  normalizeEmail,
  type StoredUser,
  type UserStore,
} from './accounts.ts';
import type { AiRunner } from './ai.ts';
import {
  type AiQuota,
  type QuotaRequest,
  type QuotaStatus,
  type ReserveRequest,
  type SettleRequest,
  StoredAiQuota,
} from './ai-quota.ts';
import { createHttpHandler } from './http.ts';
import { RoomHub } from './hub.ts';
import { workerLayoutEngine } from './layout-worker.ts';
import { authorizeMcp, hubRoom, isMcpPath, MCP_CORS_HEADERS, serveMcp } from './mcp.ts';
import {
  changeInbox,
  changeRoom,
  EMPTY_INBOX,
  EMPTY_ROOM,
  type Inbox,
  type InboxChange,
  type RoomChange,
  type RoomPeople,
} from './notices.ts';
import { createScreenshot, type TakeScreenshot } from './screenshot.ts';
import type { Storage } from './storage.ts';
import { verifyToken } from './tokens.ts';
import { createWorkerCapture, launchWorkerBrowser } from './web-capture-worker.ts';
import type {
  DurableObjectNamespace,
  DurableObjectState,
  DurableObjectStorage,
  UpgradeResponseInit,
  WebSocketPairConstructor,
} from './worker-types.ts';

declare const WebSocketPair: WebSocketPairConstructor;

export interface Env {
  OBLICUA_ROOM: DurableObjectNamespace;
  OBLICUA_SYNC_SECRET: string;
  OBLICUA_SYNC_ORIGIN?: string;
  /** Archivos de cada cuenta (H38). */
  OBLICUA_ACCOUNT: DurableObjectNamespace;
  /** Navegador de Cloudflare para importar páginas web (ADR 0056). */
  BROWSER?: unknown;
  /** Modelos de Workers AI para la IA gratis (ADR 0082). */
  AI?: AiRunner;
  /** Con cualquier valor, apaga la IA gratis (`wrangler secret put OBLICUA_AI_OFF`). */
  OBLICUA_AI_OFF?: string;
}

/** Cloudflare limita cada valor de `storage` a 128 KiB: los snapshots se guardan en trozos. */
const CHUNK_BYTES = 120 * 1024;
/** `storage.put` acepta hasta 128 claves por llamada. */
const PUT_BATCH = 100;

interface SnapshotMeta {
  generation: number;
  chunks: number;
}

/**
 * Guarda el snapshot de la sala en `state.storage`, partido en trozos. Escribe una generación
 * nueva y recién después apunta la meta a ella, así un corte no deja un snapshot mezclado. Cada
 * objeto atiende una sola sala, por eso la clave solo lleva el tipo de CRDT.
 */
export class DurableObjectSnapshotStorage implements Storage {
  private readonly storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }

  async load(_roomId: string, crdtType: string): Promise<Uint8Array | null> {
    const meta = await this.storage.get<SnapshotMeta>(`${crdtType}:meta`);
    if (meta === undefined) return null;
    const keys = Array.from({ length: meta.chunks }, (_, i) =>
      this.chunkKey(crdtType, meta.generation, i),
    );
    const parts: Uint8Array[] = [];
    for (let start = 0; start < keys.length; start += PUT_BATCH) {
      const found = await this.storage.get<Uint8Array>(keys.slice(start, start + PUT_BATCH));
      for (const key of keys.slice(start, start + PUT_BATCH)) {
        const part = found.get(key);
        if (part === undefined) throw new Error(`Falta un trozo del snapshot (${key})`);
        parts.push(part);
      }
    }
    const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length;
    }
    return data;
  }

  async save(_roomId: string, crdtType: string, data: Uint8Array): Promise<void> {
    const previous = await this.storage.get<SnapshotMeta>(`${crdtType}:meta`);
    const generation = (previous?.generation ?? 0) + 1;
    const chunks = Math.max(1, Math.ceil(data.length / CHUNK_BYTES));

    for (let start = 0; start < chunks; start += PUT_BATCH) {
      const entries: Record<string, unknown> = {};
      for (let i = start; i < Math.min(start + PUT_BATCH, chunks); i++) {
        entries[this.chunkKey(crdtType, generation, i)] = data.slice(
          i * CHUNK_BYTES,
          (i + 1) * CHUNK_BYTES,
        );
      }
      await this.storage.put(entries);
    }
    await this.storage.put({ [`${crdtType}:meta`]: { generation, chunks } satisfies SnapshotMeta });

    if (previous !== undefined) {
      const stale = Array.from({ length: previous.chunks }, (_, i) =>
        this.chunkKey(crdtType, previous.generation, i),
      );
      for (let start = 0; start < stale.length; start += PUT_BATCH) {
        await this.storage.delete(stale.slice(start, start + PUT_BATCH));
      }
    }
  }

  private chunkKey(crdtType: string, generation: number, index: number): string {
    return `${crdtType}:${generation}:${index}`;
  }
}

/** Un objeto por sala: guarda su documento y la presencia de quienes están conectados. */
export class OblicuaRoom {
  private readonly hub: RoomHub;
  private readonly takeScreenshot: TakeScreenshot | undefined;
  private roomId: string | undefined;

  constructor(state: DurableObjectState, env: Env) {
    const { BROWSER: browser, OBLICUA_SYNC_ORIGIN: editorUrl } = env;
    this.takeScreenshot =
      browser && editorUrl
        ? createScreenshot({
            launch: () => launchWorkerBrowser(browser),
            editorUrl,
            secret: env.OBLICUA_SYNC_SECRET,
            quota: new DurableAiQuota(env.OBLICUA_ACCOUNT),
          })
        : undefined;
    this.hub = new RoomHub({
      storage: new DurableObjectSnapshotStorage(state.storage),
      // Un objeto atiende una sola sala, y el token tiene que ser de esa sala.
      authenticate: async (roomId, _crdt, auth) => {
        if (roomId !== this.roomId) return null;
        const payload = await verifyToken(env.OBLICUA_SYNC_SECRET, new TextDecoder().decode(auth));
        return payload !== null && payload.roomId === roomId ? payload.permission : null;
      },
      // Con la última persona se guarda y se descarga: el objeto no necesita sostener la sala.
      idleUnloadMs: 0,
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // El MCP (ADR 0071): el Worker ya verificó el token y manda la sala y el permiso.
    if (url.pathname === '/mcp') {
      const roomId = url.searchParams.get('room');
      const permission = url.searchParams.get('permission');
      if (!roomId || (permission !== 'read' && permission !== 'write')) {
        return new Response('Pedido interno inválido', { status: 400 });
      }
      this.roomId ??= roomId;
      if (roomId !== this.roomId) return new Response('Sala equivocada', { status: 400 });
      return serveMcp(
        request,
        { roomId, permission },
        hubRoom(this.hub, roomId, workerLayoutEngine, this.takeScreenshot),
      );
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se esperaba un WebSocket', { status: 426 });
    }
    const room = url.searchParams.get('room');
    if (room === null || room === '') return new Response('Falta ?room=', { status: 400 });
    this.roomId ??= room;
    if (room !== this.roomId) return new Response('Sala equivocada', { status: 400 });

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    // Desde compatibility_date 2026 los binarios llegan como Blob por defecto (como en el
    // navegador); el hub espera los bytes enseguida y en orden.
    server.binaryType = 'arraybuffer';
    server.accept();
    const handlers = this.hub.connect({
      send: (data) => server.send(data),
      close: (code, reason) => server.close(code, reason),
    });
    server.addEventListener('message', (event) => {
      handlers.message(typeof event.data === 'string' ? event.data : new Uint8Array(event.data));
    });
    server.addEventListener('close', () => handlers.closed());
    server.addEventListener('error', () => handlers.closed());

    const init: UpgradeResponseInit = { status: 101, webSocket: client };
    return new Response(null, init);
  }
}

/**
 * Archivos de una cuenta (H38): un Durable Object por persona (`idFromName(userId)`), con un
 * valor por archivo (`file:<sala>`) y otro por miniatura (`thumb:<sala>`).
 */
export class OblicuaAccount {
  private readonly storage: DurableObjectStorage;
  /** Solo se usa en el objeto de los cupos de IA (`ia:cupo`). */
  private readonly quota: StoredAiQuota;

  constructor(state: DurableObjectState) {
    this.storage = state.storage;
    this.quota = new StoredAiQuota(state.storage);
  }

  async fetch(request: Request): Promise<Response> {
    const call = (await request.json()) as AccountCall;
    switch (call.op) {
      case 'list':
        return Response.json([
          ...(await this.storage.list<AccountFile>({ prefix: 'file:' })).values(),
        ]);
      case 'get':
        return Response.json((await this.storage.get<AccountFile>(`file:${call.roomId}`)) ?? null);
      case 'put':
        await this.storage.put({ [`file:${call.file.roomId}`]: call.file });
        return Response.json(true);
      case 'remove': {
        const removed = await this.storage.delete([`file:${call.roomId}`, `thumb:${call.roomId}`]);
        return Response.json(removed > 0);
      }
      case 'thumbnail': {
        const png = await this.storage.get<Uint8Array>(`thumb:${call.roomId}`);
        return png
          ? new Response(png as Uint8Array<ArrayBuffer>)
          : new Response(null, { status: 404 });
      }
      case 'setThumbnail':
        await this.storage.put({ [`thumb:${call.roomId}`]: base64ToBytes(call.png) });
        return Response.json(true);
      case 'projects':
        return Response.json((await this.storage.get<AccountProject[]>('projects')) ?? []);
      case 'setProjects':
        await this.storage.put({ projects: call.projects });
        return Response.json(true);
      // La cuenta en sí vive en otro objeto, con nombre `usuario:<mail>` (ADR 0057).
      case 'findUser':
        return Response.json((await this.storage.get<StoredUser>('user')) ?? null);
      case 'createUser': {
        if (await this.storage.get('user')) return Response.json(false);
        await this.storage.put({ user: call.user });
        return Response.json(true);
      }
      case 'updateUser':
        await this.storage.put({ user: call.user });
        return Response.json(true);
      // Avisos (ADR 0086): la bandeja en el objeto de la cuenta; las personas de una sala, en
      // un objeto `sala:<id>`.
      case 'room':
        return Response.json((await this.storage.get<RoomPeople>('room')) ?? EMPTY_ROOM);
      case 'changeRoom': {
        const next = changeRoom(
          (await this.storage.get<RoomPeople>('room')) ?? EMPTY_ROOM,
          call.change,
        );
        await this.storage.put({ room: next });
        return Response.json(next);
      }
      case 'inbox':
        return Response.json((await this.storage.get<Inbox>('inbox')) ?? EMPTY_INBOX);
      case 'changeInbox': {
        const next = changeInbox(
          (await this.storage.get<Inbox>('inbox')) ?? EMPTY_INBOX,
          call.change,
        );
        await this.storage.put({ inbox: next });
        return Response.json(next);
      }
      case 'aiStatus':
        return Response.json(await this.quota.status(call.request));
      case 'aiReserve':
        return Response.json((await this.quota.reserve(call.request)) ?? null);
      case 'aiSettle':
        await this.quota.settle(call.request);
        return Response.json(true);
    }
    return new Response('Operación desconocida', { status: 400 });
  }
}

type AccountCall =
  | { op: 'list' }
  | { op: 'get' | 'remove' | 'thumbnail'; roomId: string }
  | { op: 'put'; file: AccountFile }
  | { op: 'setThumbnail'; roomId: string; png: string }
  | { op: 'projects' }
  | { op: 'setProjects'; projects: AccountProject[] }
  | { op: 'findUser' }
  | { op: 'createUser' | 'updateUser'; user: StoredUser }
  | { op: 'room' | 'inbox' }
  | { op: 'changeRoom'; change: RoomChange }
  | { op: 'changeInbox'; change: InboxChange }
  | { op: 'aiStatus'; request: QuotaRequest }
  | { op: 'aiReserve'; request: ReserveRequest }
  | { op: 'aiSettle'; request: SettleRequest };

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** `AccountStore` que le habla al Durable Object de cada cuenta. */
export class DurableAccountStore implements AccountStore {
  private readonly namespace: DurableObjectNamespace;

  constructor(namespace: DurableObjectNamespace) {
    this.namespace = namespace;
  }

  private call(userId: string, body: AccountCall): Promise<Response> {
    // `userId` es un UUID; las salas van como `sala:<id>`, así no se mezclan.
    const stub = this.namespace.get(this.namespace.idFromName(userId));
    return stub.fetch(
      new Request('https://cuenta.interna/', { method: 'POST', body: JSON.stringify(body) }),
    );
  }

  async list(userId: string): Promise<AccountFile[]> {
    return (await (await this.call(userId, { op: 'list' })).json()) as AccountFile[];
  }

  async get(userId: string, roomId: string): Promise<AccountFile | undefined> {
    const file = (await (
      await this.call(userId, { op: 'get', roomId })
    ).json()) as AccountFile | null;
    return file ?? undefined;
  }

  async put(userId: string, file: AccountFile): Promise<void> {
    await this.call(userId, { op: 'put', file });
  }

  async remove(userId: string, roomId: string): Promise<boolean> {
    return (await (await this.call(userId, { op: 'remove', roomId })).json()) as boolean;
  }

  async thumbnail(userId: string, roomId: string): Promise<Uint8Array | undefined> {
    const response = await this.call(userId, { op: 'thumbnail', roomId });
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
  }

  async setThumbnail(userId: string, roomId: string, png: Uint8Array): Promise<void> {
    await this.call(userId, { op: 'setThumbnail', roomId, png: bytesToBase64(png) });
  }

  async projects(userId: string): Promise<AccountProject[]> {
    return (await (await this.call(userId, { op: 'projects' })).json()) as AccountProject[];
  }

  async setProjects(userId: string, projects: AccountProject[]): Promise<void> {
    await this.call(userId, { op: 'setProjects', projects });
  }

  async room(roomId: string): Promise<RoomPeople> {
    return (await (await this.call(`sala:${roomId}`, { op: 'room' })).json()) as RoomPeople;
  }

  async changeRoom(roomId: string, change: RoomChange): Promise<RoomPeople> {
    const response = await this.call(`sala:${roomId}`, { op: 'changeRoom', change });
    return (await response.json()) as RoomPeople;
  }

  async inbox(userId: string): Promise<Inbox> {
    return (await (await this.call(userId, { op: 'inbox' })).json()) as Inbox;
  }

  async changeInbox(userId: string, change: InboxChange): Promise<Inbox> {
    return (await (await this.call(userId, { op: 'changeInbox', change })).json()) as Inbox;
  }
}

/** Las cuentas: un objeto por mail (`usuario:<mail>`), así registrarse dos veces no se pisa. */
export class DurableUserStore implements UserStore {
  private readonly namespace: DurableObjectNamespace;

  constructor(namespace: DurableObjectNamespace) {
    this.namespace = namespace;
  }

  private async call(email: string, body: AccountCall): Promise<unknown> {
    const stub = this.namespace.get(this.namespace.idFromName(`usuario:${normalizeEmail(email)}`));
    const response = await stub.fetch(
      new Request('https://cuenta.interna/', { method: 'POST', body: JSON.stringify(body) }),
    );
    return response.json();
  }

  async find(email: string): Promise<StoredUser | undefined> {
    return ((await this.call(email, { op: 'findUser' })) as StoredUser | null) ?? undefined;
  }

  async create(user: StoredUser): Promise<boolean> {
    return (await this.call(user.email, { op: 'createUser', user })) as boolean;
  }

  async update(user: StoredUser): Promise<void> {
    await this.call(user.email, { op: 'updateUser', user });
  }
}

/** Los cupos de la IA gratis: un solo objeto para toda la app, así el tope es exacto. */
export class DurableAiQuota implements AiQuota {
  private readonly namespace: DurableObjectNamespace;

  constructor(namespace: DurableObjectNamespace) {
    this.namespace = namespace;
  }

  private async call(body: AccountCall): Promise<unknown> {
    const stub = this.namespace.get(this.namespace.idFromName('ia:cupo'));
    const response = await stub.fetch(
      new Request('https://cuenta.interna/', { method: 'POST', body: JSON.stringify(body) }),
    );
    // Sin cupo confirmado no se llama al modelo.
    if (!response.ok) throw new Error('No se pudo leer el cupo de la IA');
    return response.json();
  }

  async status(request: QuotaRequest): Promise<QuotaStatus> {
    return (await this.call({ op: 'aiStatus', request })) as QuotaStatus;
  }

  async reserve(request: ReserveRequest): Promise<'persona' | 'app' | undefined> {
    return (
      ((await this.call({ op: 'aiReserve', request })) as 'persona' | 'app' | null) ?? undefined
    );
  }

  async settle(request: SettleRequest): Promise<void> {
    await this.call({ op: 'aiSettle', request });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const api = createHttpHandler({
      secret: env.OBLICUA_SYNC_SECRET,
      ...(env.OBLICUA_SYNC_ORIGIN === undefined ? {} : { allowedOrigin: env.OBLICUA_SYNC_ORIGIN }),
      accounts: {
        store: new DurableAccountStore(env.OBLICUA_ACCOUNT),
        users: new DurableUserStore(env.OBLICUA_ACCOUNT),
      },
      ...(env.AI
        ? {
            ai: {
              runner: env.AI,
              quota: new DurableAiQuota(env.OBLICUA_ACCOUNT),
              off: Boolean(env.OBLICUA_AI_OFF),
            },
          }
        : {}),
      ...(env.BROWSER
        ? { webCapture: createWorkerCapture(env.BROWSER), webCaptureNeedsAccount: true }
        : {}),
    });
    const path = new URL(request.url).pathname;
    if (isMcpPath(path)) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
      }
      const access = await authorizeMcp(request, env.OBLICUA_SYNC_SECRET);
      if (access instanceof Response) return access;
      // Cada sala vive en su objeto: el pedido sigue ahí, con la sala y el permiso ya verificados.
      const inner = new URL('https://sala.interna/mcp');
      inner.searchParams.set('room', access.roomId);
      inner.searchParams.set('permission', access.permission);
      const stub = env.OBLICUA_ROOM.get(env.OBLICUA_ROOM.idFromName(access.roomId));
      return stub.fetch(
        new Request(inner, {
          method: request.method,
          headers: request.headers,
          body: request.body,
        }),
      );
    }

    const response = await api(request);
    if (response !== undefined) return response;

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const room = new URL(request.url).searchParams.get('room');
      if (room === null || room === '') return new Response('Falta ?room=', { status: 400 });
      return env.OBLICUA_ROOM.get(env.OBLICUA_ROOM.idFromName(room)).fetch(request);
    }
    return new Response('No existe', { status: 404 });
  },
};
