/**
 * Los pocos tipos de Cloudflare Workers que usa `worker.ts`, declarados a mano para no sumar
 * `@cloudflare/workers-types`. Son un subconjunto de los reales: si Cloudflare cambia algo,
 * `wrangler` lo avisa al desplegar.
 */

export interface DurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
  list<T = unknown>(options: { prefix: string }): Promise<Map<string, T>>;
}

export interface DurableObjectState {
  storage: DurableObjectStorage;
  /** Termina de ejecutar lo pendiente aunque la petición ya haya respondido. */
  waitUntil(promise: Promise<unknown>): void;
}

export interface DurableObjectId {
  toString(): string;
}

export interface DurableObjectStub {
  fetch(request: Request): Promise<Response>;
}

export interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}

/** El extremo del servidor de un par de WebSockets. */
export interface WorkerWebSocket {
  /** Cómo llegan los mensajes binarios; con fechas de compatibilidad recientes, `blob` por defecto. */
  binaryType: 'arraybuffer' | 'blob';
  accept(): void;
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(
    type: 'message',
    listener: (event: { data: string | ArrayBuffer }) => void,
  ): void;
  addEventListener(type: 'close' | 'error', listener: () => void): void;
}

export interface WorkerWebSocketPair {
  0: WebSocket;
  1: WorkerWebSocket;
}

/** `WebSocketPair` es un global del runtime de Workers; se declara en worker.ts. */
export type WebSocketPairConstructor = new () => WorkerWebSocketPair;

/** Cloudflare permite `webSocket` en la respuesta de una actualización de protocolo (101). */
export type UpgradeResponseInit = ResponseInit & { webSocket: WebSocket };
