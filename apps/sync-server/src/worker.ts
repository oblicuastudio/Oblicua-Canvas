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
 * Todavía no se desplegó (falta una cuenta de Cloudflare); solo se comprueba que compile. Ver
 * wrangler.toml y el README.
 */
import { createHttpHandler } from './http.ts';
import { RoomHub } from './hub.ts';
import type { Storage } from './storage.ts';
import { verifyToken } from './tokens.ts';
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
  private roomId: string | undefined;

  constructor(state: DurableObjectState, env: Env) {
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
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se esperaba un WebSocket', { status: 426 });
    }
    const room = new URL(request.url).searchParams.get('room');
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const api = createHttpHandler({
      secret: env.OBLICUA_SYNC_SECRET,
      ...(env.OBLICUA_SYNC_ORIGIN === undefined ? {} : { allowedOrigin: env.OBLICUA_SYNC_ORIGIN }),
    });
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
