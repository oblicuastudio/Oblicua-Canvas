import { LoroAdaptor, LoroEphemeralAdaptor } from 'loro-adaptors/loro';
import { EphemeralStore, type LoroDoc } from 'loro-crdt';
import {
  LoroWebsocketClient,
  type LoroWebsocketClientRoom,
  type RoomJoinStatusValue,
} from 'loro-websocket';

/**
 * Conexión de un documento con el servidor de sync (H19, ADR 0036): el mismo `LoroDoc` que ya
 * usa la sesión se suma a una sala del servidor con el cliente oficial de Loro. Lo que llega de
 * otras personas entra por Loro y la sesión lo convierte en parches (como entre pestañas), sin
 * pasar por el historial de deshacer. La presencia (cursores, selección: H20) va por una sala
 * efímera aparte con el mismo id.
 *
 * - `connecting`: conectando o entrando a la sala.
 * - `connected`: en la sala; los cambios van y vienen.
 * - `disconnected`: sin conexión; el cliente reintenta solo y, al volver, manda lo pendiente.
 * - `denied`: el servidor no aceptó el enlace (inválido, vencido o de otra sala). No reintenta.
 */
export type RemoteStatus = 'connecting' | 'connected' | 'disconnected' | 'denied';

export type RemotePermission = 'read' | 'write';

/** Dónde está la sala y con qué enlace se entra. Es lo que se guarda en el dispositivo. */
export interface RemoteLink {
  /** URL del servidor (`wss://…` o `ws://localhost:8787`). */
  readonly url: string;
  readonly roomId: string;
  /** Token del enlace (lectura o edición). */
  readonly token: string;
}

export interface RemoteOptions extends RemoteLink {
  /** Tiempo de vida de la presencia de alguien que se fue sin avisar (por defecto 15 s). */
  readonly presenceTimeoutMs?: number;
}

export interface RemoteConnection extends RemoteLink {
  /** Permiso que dice el token (sin verificar: lo verifica el servidor). */
  readonly permission: RemotePermission | undefined;
  readonly presence: EphemeralStore;
  status(): RemoteStatus;
  onStatus(listener: (status: RemoteStatus) => void): () => void;
  /** Espera a estar en la sala. Falla si el servidor rechaza el enlace. */
  joined(): Promise<void>;
  /** Espera a tener todo lo que tiene el servidor (al entrar). */
  synced(): Promise<void>;
  close(): Promise<void>;
}

/** La sala va también en la URL: el despliegue en Durable Objects la usa para enrutar. */
export function roomUrl(url: string, roomId: string): string {
  const target = new URL(url);
  target.searchParams.set('room', roomId);
  return target.toString();
}

/** Lo que dice un token de enlace (`v1.<payload>.<firma>`), sin verificar la firma. */
export interface TokenClaims {
  roomId: string;
  permission: RemotePermission;
  expiresAt?: number;
}

/** Lee un token de enlace para la interfaz. No lo verifica: eso lo hace el servidor. */
export function readToken(token: string): TokenClaims | undefined {
  const [version, payload] = token.split('.');
  if (version !== 'v1' || !payload) return undefined;
  try {
    const base64 = payload.replaceAll('-', '+').replaceAll('_', '/');
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Partial<TokenClaims>;
    if (typeof claims.roomId !== 'string') return undefined;
    if (claims.permission !== 'read' && claims.permission !== 'write') return undefined;
    return {
      roomId: claims.roomId,
      permission: claims.permission,
      ...(typeof claims.expiresAt === 'number' ? { expiresAt: claims.expiresAt } : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * Conecta `doc` con una sala sin esperar: devuelve la conexión enseguida, en `connecting`, y
 * entra a la sala en segundo plano (si el servidor no está, sigue reintentando).
 */
export function openRemote(doc: LoroDoc, options: RemoteOptions): RemoteConnection {
  const client = new LoroWebsocketClient({ url: roomUrl(options.url, options.roomId) });
  const auth = new TextEncoder().encode(options.token);
  const presence = new EphemeralStore(options.presenceTimeoutMs ?? 15_000);
  const listeners = new Set<(status: RemoteStatus) => void>();
  let roomStatus: RoomJoinStatusValue = 'connecting';
  let closed = false;

  const status = (): RemoteStatus => {
    if (roomStatus === 'error') return 'denied';
    if (closed || client.getStatus() === 'disconnected') return 'disconnected';
    if (roomStatus === 'joined') return 'connected';
    if (roomStatus === 'reconnecting' || roomStatus === 'disconnected') return 'disconnected';
    return 'connecting';
  };
  let last = status();
  const notify = () => {
    const next = status();
    if (next === last) return;
    last = next;
    for (const listener of listeners) listener(next);
  };
  const stopClientStatus = client.onStatusChange(notify);

  // Las salas ya unidas, para salir de ellas al cerrar sin esperar a las que no entraron.
  const entered: LoroWebsocketClientRoom[] = [];
  const room: Promise<LoroWebsocketClientRoom> = client.join({
    roomId: options.roomId,
    crdtAdaptor: new LoroAdaptor(doc),
    auth,
    onStatusChange: (next) => {
      roomStatus = next;
      notify();
    },
  });
  void room.then(
    (joined) => entered.push(joined),
    () => undefined,
  );
  const presenceRoom = room.then(() =>
    client.join({
      roomId: options.roomId,
      crdtAdaptor: new LoroEphemeralAdaptor(presence),
      auth,
    }),
  );
  void presenceRoom.then(
    (joined) => entered.unshift(joined),
    () => undefined,
  );
  // Un rechazo se ve en `status()` y en `joined()`; acá solo se evita el aviso de promesa suelta.
  room.catch(() => undefined);
  presenceRoom.catch(() => undefined);

  const claims = readToken(options.token);
  return {
    url: options.url,
    roomId: options.roomId,
    token: options.token,
    permission: claims?.permission,
    presence,
    status,
    onStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async joined() {
      await room;
    },
    async synced() {
      await (await room).waitForReachingServerVersion();
    },
    async close() {
      if (closed) return;
      closed = true;
      stopClientStatus();
      for (const joined of entered.splice(0)) await joined.destroy().catch(() => undefined);
      // loro-websocket 0.6.2: el `connect()` que lanza el propio cliente devuelve una promesa que
      // nadie atiende, y `destroy()` la rechaza si nunca llegó a conectarse (un rechazo sin
      // manejar). Sin el rechazo, esa promesa queda pendiente y se libera con el cliente.
      (client as unknown as { rejectConnected?: unknown }).rejectConnected = undefined;
      client.destroy();
      notify();
      listeners.clear();
    },
  };
}

/** Conecta `doc` con una sala y espera a estar adentro (falla si el enlace no sirve). */
export async function connectRemote(
  doc: LoroDoc,
  options: RemoteOptions,
): Promise<RemoteConnection> {
  const remote = openRemote(doc, options);
  try {
    await remote.joined();
  } catch (error) {
    await remote.close();
    throw error;
  }
  return remote;
}

/** URL de la API HTTP del servidor: la misma que la del WebSocket, con `http(s)`. */
export function apiUrl(url: string): string {
  const target = new URL(url);
  if (target.protocol === 'ws:') target.protocol = 'http:';
  else if (target.protocol === 'wss:') target.protocol = 'https:';
  target.search = '';
  target.hash = '';
  return target.toString().replace(/\/$/, '');
}

/** El servidor contestó con un error (o no contestó). */
export class RemoteApiError extends Error {
  override readonly name = 'RemoteApiError';
  /** Código HTTP, o `0` si no se pudo llegar al servidor. */
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function callApi(input: string, init: RequestInit): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    throw new RemoteApiError(0, `No se pudo llegar al servidor de sync: ${String(error)}`);
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof body.error === 'string' ? body.error : response.statusText;
    throw new RemoteApiError(response.status, message);
  }
  return body;
}

/** Crea una sala en el servidor. Devuelve el enlace de edición que es la llave de la sala. */
export async function createRoom(url: string): Promise<RemoteLink> {
  const body = await callApi(`${apiUrl(url)}/api/rooms`, { method: 'POST' });
  if (typeof body.roomId !== 'string' || typeof body.token !== 'string') {
    throw new RemoteApiError(200, 'Respuesta inválida del servidor de sync');
  }
  return { url, roomId: body.roomId, token: body.token };
}

export interface ShareLinkOptions {
  permission: RemotePermission;
  /** Vencimiento en segundos (hasta un año). Sin él, no vence. */
  expiresInSeconds?: number;
}

/** Crea el token de un enlace para compartir la sala de `link` (hace falta permiso de edición). */
export async function createShareToken(
  link: RemoteLink,
  options: ShareLinkOptions,
): Promise<string> {
  const body = await callApi(
    `${apiUrl(link.url)}/api/rooms/${encodeURIComponent(link.roomId)}/links`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${link.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(options),
    },
  );
  if (typeof body.token !== 'string') {
    throw new RemoteApiError(200, 'Respuesta inválida del servidor de sync');
  }
  return body.token;
}
