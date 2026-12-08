import { LoroAdaptor, LoroEphemeralAdaptor } from 'loro-adaptors/loro';
import { EphemeralStore, type LoroDoc } from 'loro-crdt';
import { LoroWebsocketClient } from 'loro-websocket';

/**
 * Conexión de un documento con el servidor de sync (H19, ADR 0036): el mismo `LoroDoc` que ya
 * usa la sesión se suma a una sala del servidor con el cliente oficial de Loro. Lo que llega de
 * otras personas entra por Loro y la sesión lo convierte en parches (como entre pestañas), sin
 * pasar por el historial de deshacer. La presencia (cursores, selección: H20) va por una sala
 * efímera aparte con el mismo id.
 */
export type RemoteStatus = 'connecting' | 'connected' | 'disconnected';

export interface RemoteOptions {
  /** URL del servidor (`wss://…` o `ws://localhost:8787`). */
  readonly url: string;
  readonly roomId: string;
  /** Token del enlace (lectura o edición). */
  readonly token: string;
  /** Tiempo de vida de la presencia de alguien que se fue (por defecto 30 s). */
  readonly presenceTimeoutMs?: number;
}

export interface RemoteConnection {
  readonly roomId: string;
  readonly presence: EphemeralStore;
  status(): RemoteStatus;
  onStatus(listener: (status: RemoteStatus) => void): () => void;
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

export async function connectRemote(
  doc: LoroDoc,
  options: RemoteOptions,
): Promise<RemoteConnection> {
  const client = new LoroWebsocketClient({ url: roomUrl(options.url, options.roomId) });
  const auth = new TextEncoder().encode(options.token);
  const presence = new EphemeralStore(options.presenceTimeoutMs ?? 30_000);
  await client.waitConnected();
  const room = await client.join({
    roomId: options.roomId,
    crdtAdaptor: new LoroAdaptor(doc),
    auth,
  });
  const presenceRoom = await client.join({
    roomId: options.roomId,
    crdtAdaptor: new LoroEphemeralAdaptor(presence),
    auth,
  });
  return {
    roomId: options.roomId,
    presence,
    status: () => client.getStatus() as RemoteStatus,
    onStatus: (listener) => client.onStatusChange((status) => listener(status as RemoteStatus)),
    synced: () => room.waitForReachingServerVersion(),
    async close() {
      await presenceRoom.destroy();
      await room.destroy();
      client.destroy();
    },
  };
}
