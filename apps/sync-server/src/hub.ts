/**
 * RoomHub: la lógica del servidor de sincronización, sin depender del transporte.
 *
 * Habla el protocolo `loro-protocol` con el cliente oficial (`loro-websocket`) y se comporta
 * como el `SimpleServer` de ese paquete, que usamos de referencia: mismas respuestas al unirse,
 * mismos acks y mismo relevo entre miembros. Las diferencias son a propósito:
 *  - mantiene un `LoroDoc` vivo por sala en vez de reconstruirlo desde el snapshot en cada
 *    actualización;
 *  - parte en fragmentos lo que supera el tamaño máximo de mensaje (el SimpleServer manda el
 *    snapshot entero en un solo mensaje);
 *  - no deja que un miembro de solo lectura abra un lote fragmentado, y valida los índices y el
 *    tamaño de los fragmentos;
 *  - procesa los mensajes de cada conexión de a uno, en orden;
 *  - guarda al irse el último miembro y descarga de memoria las salas ociosas.
 *
 * Adaptado de `SimpleServer` (loro-websocket 0.6.2, https://github.com/loro-dev/protocol),
 * licencia MIT:
 *
 *   MIT License. Copyright (c) Loro Team (loro-dev).
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this
 *   software and associated documentation files (the "Software"), to deal in the Software
 *   without restriction, including without limitation the rights to use, copy, modify, merge,
 *   publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons
 *   to whom the Software is furnished to do so, subject to the following conditions: The above
 *   copyright notice and this permission notice shall be included in all copies or substantial
 *   portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 *   EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
 *   FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
 *   HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 *   CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR
 *   THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import { EphemeralStore, LoroDoc, VersionVector } from 'loro-crdt';
import {
  bytesToHex,
  CrdtType,
  decode,
  encode,
  type HexString,
  JoinErrorCode,
  type JoinRequest,
  MAX_MESSAGE_SIZE,
  MessageType,
  type Permission,
  type ProtocolMessage,
  UpdateStatusCode,
} from 'loro-protocol';
import type { Storage } from './storage.ts';

/** Una conexión abierta. El transporte (ws en Node, WebSocketPair en Workers) la implementa. */
export interface Connection {
  send(data: Uint8Array | string): void;
  close(code?: number, reason?: string): void;
}

/** Lo que el transporte le reenvía al hub de cada conexión. */
export interface ConnectionHandlers {
  message(data: Uint8Array | string): void;
  closed(): void;
}

/**
 * Decide si una conexión puede entrar a una sala y con qué permiso. `auth` son los bytes que el
 * cliente mandó al unirse. Devuelve `null` para rechazar.
 */
export type Authenticate = (
  roomId: string,
  crdtType: CrdtType,
  auth: Uint8Array,
) => Promise<Permission | null> | Permission | null;

export interface HubLogger {
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export interface RoomHubOptions {
  storage: Storage;
  authenticate: Authenticate;
  /** Cada cuánto se guardan las salas con cambios y se descargan las ociosas. */
  saveIntervalMs?: number;
  /** Cuánto se queda en memoria una sala sin miembros antes de descargarla (0 = enseguida). */
  idleUnloadMs?: number;
  /** Tiempo de vida de cada entrada de presencia que se guarda para los que llegan después. */
  ephemeralTimeoutMs?: number;
  /** Tamaño máximo de una actualización completa (reensamblada). */
  maxUpdateBytes?: number;
  /** Cuánto se espera al resto de los fragmentos de un lote. */
  fragmentTimeoutMs?: number;
  logger?: HubLogger;
}

const DEFAULT_SAVE_INTERVAL_MS = 15_000;
const DEFAULT_IDLE_UNLOAD_MS = 30_000;
const DEFAULT_EPHEMERAL_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_UPDATE_BYTES = 32 * 1024 * 1024;
const DEFAULT_FRAGMENT_TIMEOUT_MS = 10_000;
/** Igual que el cliente: deja margen bajo MAX_MESSAGE_SIZE para la cabecera del mensaje. */
const FRAGMENT_LIMIT = Math.max(1, Math.min(240 * 1024, MAX_MESSAGE_SIZE - 4096));
const MAX_FRAGMENTS = 4096;

/** Lo que cambia entre un documento Loro persistente y el estado efímero (presencia). */
interface RoomBackend {
  /** Se guarda en el almacenamiento. */
  readonly persistent: boolean;
  /** Se manda el estado a quien llega aunque no haya nadie más. */
  readonly backfillWhenAlone: boolean;
  /** Versión del servidor y lo que le falta a un cliente que declara `clientVersion`. */
  join(clientVersion: Uint8Array): { version: Uint8Array; updates: Uint8Array[] };
  /** Aplica lo que mandó `owner` (el miembro que lo mandó). */
  apply(updates: Uint8Array[], owner: object): void;
  /**
   * El miembro se fue: devuelve lo que hay que mandar a los demás para que lo olviden (la
   * presencia que había dejado). Sin este método, no hay nada que olvidar.
   */
  forget?(owner: object): Uint8Array[];
  snapshot(): Uint8Array;
  dispose(): void;
}

class LoroBackend implements RoomBackend {
  readonly persistent = true;
  readonly backfillWhenAlone = true;
  private readonly doc = new LoroDoc();

  load(data: Uint8Array): void {
    try {
      this.doc.import(data);
    } catch (error) {
      this.doc.free();
      throw error;
    }
  }

  join(clientVersion: Uint8Array): { version: Uint8Array; updates: Uint8Array[] } {
    const server = this.doc.oplogVersion();
    try {
      const version = server.encode();
      if (clientVersion.length === 0) {
        return { version, updates: [this.doc.export({ mode: 'snapshot' })] };
      }
      const client = VersionVector.decode(clientVersion);
      try {
        const comparison = client.compare(server);
        // El cliente ya tiene todo lo del servidor: no hay nada que mandarle.
        if (comparison !== undefined && comparison >= 0) return { version, updates: [] };
        return { version, updates: [this.doc.export({ mode: 'update', from: client })] };
      } finally {
        client.free();
      }
    } finally {
      server.free();
    }
  }

  apply(updates: Uint8Array[]): void {
    this.doc.importBatch(updates.filter((update) => update.length > 0));
  }

  snapshot(): Uint8Array {
    return this.doc.export({ mode: 'snapshot' });
  }

  dispose(): void {
    this.doc.free();
  }
}

/**
 * Presencia: solo se retransmite; se recuerda lo vigente para quien llega después. También se
 * recuerda qué claves mandó cada miembro, para borrarlas cuando se va (H20): así quien cierra
 * la pestaña o se queda sin conexión desaparece enseguida, sin esperar a que venza.
 */
class EphemeralBackend implements RoomBackend {
  readonly persistent = false;
  readonly backfillWhenAlone = false;
  private readonly store: EphemeralStore;
  private readonly owners = new Map<object, Set<string>>();
  private applying: object | undefined;
  private readonly stop: () => void;
  private disposed = false;

  constructor(timeoutMs: number) {
    this.store = new EphemeralStore(timeoutMs);
    this.stop = this.store.subscribe((event) => {
      for (const key of event.removed) for (const keys of this.owners.values()) keys.delete(key);
      if (event.by !== 'import' || this.applying === undefined) return;
      let keys = this.owners.get(this.applying);
      if (!keys) {
        keys = new Set();
        this.owners.set(this.applying, keys);
      }
      for (const key of [...event.added, ...event.updated]) keys.add(key);
    });
  }

  /** Escribe una entrada propia del servidor (la presencia del agente MCP) y devuelve qué mandar. */
  setLocal(key: string, value: unknown): Uint8Array[] {
    const updates: Uint8Array[] = [];
    const stop = this.store.subscribeLocalUpdates((bytes) => updates.push(bytes));
    try {
      this.store.set(key, value as never);
    } finally {
      stop();
    }
    return updates;
  }

  forget(owner: object): Uint8Array[] {
    const keys = this.owners.get(owner);
    this.owners.delete(owner);
    // Una sala ya descargada (al apagar el servidor) no tiene a quién avisar.
    if (this.disposed || !keys || keys.size === 0) return [];
    const updates: Uint8Array[] = [];
    const stopLocal = this.store.subscribeLocalUpdates((bytes) => updates.push(bytes));
    try {
      for (const key of keys) if (this.store.get(key) !== undefined) this.store.delete(key);
    } finally {
      stopLocal();
    }
    return updates;
  }

  join(): { version: Uint8Array; updates: Uint8Array[] } {
    const updates = this.store.keys().length > 0 ? [this.store.encodeAll()] : [];
    return { version: new Uint8Array(), updates };
  }

  apply(updates: Uint8Array[], owner: object): void {
    this.applying = owner;
    try {
      for (const update of updates) if (update.length > 0) this.store.apply(update);
    } finally {
      this.applying = undefined;
    }
  }

  snapshot(): Uint8Array {
    return this.store.encodeAll();
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.store.destroy();
    this.store.inner.free();
  }
}

interface Room {
  readonly key: string;
  readonly roomId: string;
  readonly crdt: CrdtType;
  readonly backend: RoomBackend;
  readonly members: Set<Member>;
  dirty: boolean;
  /** Cadena de guardados: se guarda de a uno por sala. */
  saving: Promise<void>;
  /** Desde cuándo no tiene miembros (`null` si tiene). */
  idleSince: number | null;
  disposed: boolean;
}

interface FragmentBatch {
  readonly roomKey: string;
  readonly header: { fragmentCount: number; totalSizeBytes: number };
  readonly parts: (Uint8Array | undefined)[];
  received: number;
  timer: ReturnType<typeof setTimeout>;
}

interface Membership {
  room: Room;
  permission: Permission;
}

/**
 * Quién puede mandar cambios: al documento, solo con permiso de edición; a la presencia, también
 * quien solo ve (H20: su cursor se ve, como en Figma). La presencia no se guarda.
 */
function canUpdate(membership: Membership): boolean {
  return membership.permission === 'write' || !membership.room.backend.persistent;
}

interface Member {
  readonly conn: Connection;
  readonly memberships: Map<string, Membership>;
  readonly fragments: Map<string, FragmentBatch>;
  /** Los mensajes de una conexión se procesan de a uno, en el orden en que llegaron. */
  queue: Promise<void>;
  closed: boolean;
}

const roomKeyOf = (roomId: string, crdt: CrdtType): string => `${crdt}${roomId}`;
/** Dueño de los cambios que hace el propio servidor (el MCP). */
const SERVER_OWNER = {};
const batchKeyOf = (roomKey: string, batchId: string): string => `${roomKey}|${batchId}`;
const newBatchId = (): HexString => bytesToHex(crypto.getRandomValues(new Uint8Array(8)));

function isSupported(crdt: CrdtType): boolean {
  return crdt === CrdtType.Loro || crdt === CrdtType.LoroEphemeralStore;
}

export class RoomHub {
  private readonly options: RoomHubOptions;
  private readonly logger: HubLogger;
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room>>();
  private readonly members = new Set<Member>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private closing = false;

  constructor(options: RoomHubOptions) {
    this.options = options;
    this.logger = options.logger ?? console;
  }

  /** Cantidad de salas cargadas en memoria (para pruebas y diagnóstico). */
  get loadedRooms(): number {
    return this.rooms.size;
  }

  /** Registra una conexión nueva y devuelve lo que el transporte tiene que reenviarle. */
  connect(conn: Connection): ConnectionHandlers {
    const member: Member = {
      conn,
      memberships: new Map(),
      fragments: new Map(),
      queue: Promise.resolve(),
      closed: false,
    };
    if (this.closing) {
      this.closeConn(conn, 1001, 'Servidor detenido');
      member.closed = true;
      return { message: () => {}, closed: () => {} };
    }
    this.members.add(member);
    this.ensureTimer();

    return {
      message: (data) => {
        if (member.closed || this.closing) return;
        if (typeof data === 'string') {
          // Latido de la capa de aplicación; no pasa por la cola para responder siempre.
          if (data === 'ping') this.send(member, 'pong');
          return;
        }
        member.queue = member.queue.then(() => this.handleBinary(member, data));
      },
      closed: () => this.disconnect(member),
    };
  }

  /**
   * El snapshot del documento de una sala, tal como está ahora (para el MCP, ADR 0071). La
   * carga si no está en memoria y, si nadie la tiene abierta, la deja como cualquier sala ociosa.
   */
  async documentSnapshot(roomId: string): Promise<Uint8Array> {
    if (this.closing) throw new Error('Servidor detenido');
    const room = await this.acquire(roomId, CrdtType.Loro);
    try {
      return room.backend.snapshot();
    } finally {
      this.markIdleIfEmpty(room);
    }
  }

  /**
   * Aplica a una sala un cambio que viene del servidor (del MCP, ADR 0072) y lo manda a todos los
   * que la tienen abierta, como si fuera de otro miembro. Se guarda enseguida.
   */
  async applyDocumentUpdate(roomId: string, update: Uint8Array): Promise<void> {
    if (this.closing) throw new Error('Servidor detenido');
    const room = await this.acquire(roomId, CrdtType.Loro);
    try {
      room.dirty = true;
      room.backend.apply([update], SERVER_OWNER);
      for (const member of room.members) {
        this.sendUpdates(member, CrdtType.Loro, roomId, [update], newBatchId());
      }
      await this.saveRoom(room);
    } finally {
      this.markIdleIfEmpty(room);
    }
  }

  /**
   * Publica una entrada de presencia del servidor (el agente MCP) en una sala, si hay alguien
   * conectado para verla. Vence como cualquier otra.
   */
  announce(roomId: string, key: string, value: unknown): void {
    const room = this.rooms.get(roomKeyOf(roomId, CrdtType.LoroEphemeralStore));
    if (room === undefined || room.members.size === 0 || room.disposed) return;
    if (!(room.backend instanceof EphemeralBackend)) return;
    const updates = room.backend.setLocal(key, value);
    if (updates.length === 0) return;
    for (const member of room.members) {
      this.sendUpdates(member, CrdtType.LoroEphemeralStore, roomId, updates, newBatchId());
    }
  }

  /** Guarda todas las salas con cambios. */
  async saveAll(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => this.saveRoom(room)));
  }

  /** Cierra las conexiones, guarda todo y libera la memoria. El hub no se puede volver a usar. */
  async close(): Promise<void> {
    this.closing = true;
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    for (const member of this.members) this.closeConn(member.conn, 1001, 'Servidor detenido');
    await Promise.all([...this.loading.values()].map((pending) => pending.catch(() => undefined)));
    await this.saveAll();
    for (const room of [...this.rooms.values()]) this.dispose(room);
    for (const member of this.members) this.clearFragments(member);
    this.members.clear();
  }

  // --- Conexiones ---------------------------------------------------------------------------

  private async handleBinary(member: Member, data: Uint8Array): Promise<void> {
    if (member.closed) return;
    let message: ProtocolMessage;
    try {
      message = decode(data);
    } catch (error) {
      this.logger.warn('Mensaje del protocolo inválido:', error);
      this.closeConn(member.conn, 1002, 'Protocol error');
      return;
    }

    try {
      switch (message.type) {
        case MessageType.JoinRequest:
          await this.handleJoin(member, message);
          break;
        case MessageType.DocUpdate:
          this.handleUpdate(member, message.crdt, message.roomId, message.batchId, message.updates);
          break;
        case MessageType.DocUpdateFragmentHeader:
          this.handleFragmentHeader(member, message);
          break;
        case MessageType.DocUpdateFragment:
          this.handleFragment(member, message);
          break;
        case MessageType.Leave:
          this.leave(member, roomKeyOf(message.roomId, message.crdt));
          break;
        case MessageType.Ack:
          if (message.status !== UpdateStatusCode.Ok) {
            this.logger.warn(
              `Un cliente rechazó una actualización de ${message.crdt}${message.roomId} (estado ${message.status})`,
            );
          }
          break;
        case MessageType.RoomError:
        case MessageType.JoinResponseOk:
        case MessageType.JoinError:
          // Mensajes que solo manda el servidor; un cliente no debería enviarlos. Se ignoran.
          break;
      }
    } catch (error) {
      this.logger.error('Error al procesar un mensaje:', error);
      if (message.type === MessageType.DocUpdate) {
        this.ack(member, message.crdt, message.roomId, message.batchId, UpdateStatusCode.Unknown);
      }
    }
  }

  private disconnect(member: Member): void {
    if (member.closed) return;
    member.closed = true;
    this.members.delete(member);
    this.clearFragments(member);
    for (const key of [...member.memberships.keys()]) this.leave(member, key);
  }

  private clearFragments(member: Member): void {
    for (const batch of member.fragments.values()) clearTimeout(batch.timer);
    member.fragments.clear();
  }

  private send(member: Member, data: Uint8Array | string): void {
    try {
      member.conn.send(data);
    } catch (error) {
      this.logger.warn('No se pudo enviar a una conexión:', error);
    }
  }

  private sendMessage(member: Member, message: ProtocolMessage): void {
    this.send(member, encode(message));
  }

  private closeConn(conn: Connection, code: number, reason: string): void {
    try {
      conn.close(code, reason);
    } catch (error) {
      this.logger.warn('No se pudo cerrar una conexión:', error);
    }
  }

  // --- Unirse y salir -----------------------------------------------------------------------

  private async handleJoin(member: Member, message: JoinRequest): Promise<void> {
    const { crdt, roomId } = message;
    const joinError = (code: JoinErrorCode, text: string) =>
      this.sendMessage(member, { type: MessageType.JoinError, crdt, roomId, code, message: text });

    if (!isSupported(crdt)) {
      joinError(JoinErrorCode.Unknown, 'Tipo de CRDT no soportado');
      return;
    }

    let permission: Permission | null;
    try {
      permission = await this.options.authenticate(roomId, crdt, message.auth);
    } catch (error) {
      this.logger.warn('Falló la autenticación:', error);
      permission = null;
    }
    if (permission === null) {
      joinError(JoinErrorCode.AuthFailed, 'Autenticación fallida');
      return;
    }

    let room: Room;
    try {
      room = await this.acquire(roomId, crdt);
      // Si la sala se descargó mientras tanto, se vuelve a cargar.
      while (room.disposed) room = await this.acquire(roomId, crdt);
    } catch (error) {
      this.logger.error(`No se pudo cargar la sala ${roomId}:`, error);
      joinError(JoinErrorCode.Unknown, 'No se pudo cargar la sala');
      return;
    }
    if (member.closed) {
      this.markIdleIfEmpty(room);
      return;
    }

    let joined: { version: Uint8Array; updates: Uint8Array[] };
    try {
      joined = room.backend.join(message.version);
    } catch (error) {
      this.markIdleIfEmpty(room);
      joinError(JoinErrorCode.Unknown, error instanceof Error ? error.message : 'Versión inválida');
      return;
    }

    const hadOthers = [...room.members].some((other) => other !== member);
    room.members.add(member);
    room.idleSince = null;
    member.memberships.set(room.key, { room, permission });

    this.sendMessage(member, {
      type: MessageType.JoinResponseOk,
      crdt,
      roomId,
      permission,
      version: joined.version,
    });
    if ((hadOthers || room.backend.backfillWhenAlone) && joined.updates.length > 0) {
      this.sendUpdates(member, crdt, roomId, joined.updates, newBatchId());
    }
  }

  private leave(member: Member, roomKey: string): void {
    const membership = member.memberships.get(roomKey);
    if (membership === undefined) return;
    member.memberships.delete(roomKey);
    for (const [key, batch] of member.fragments) {
      if (batch.roomKey !== roomKey) continue;
      clearTimeout(batch.timer);
      member.fragments.delete(key);
    }
    const { room } = membership;
    room.members.delete(member);
    // Su presencia se borra para todos (no hace falta esperar a que venza).
    const forgotten = room.backend.forget?.(member) ?? [];
    if (forgotten.length > 0) {
      for (const other of room.members) {
        this.sendUpdates(other, room.crdt, room.roomId, forgotten, newBatchId());
      }
    }
    this.markIdleIfEmpty(room);
  }

  // --- Actualizaciones ----------------------------------------------------------------------

  private ack(
    member: Member,
    crdt: CrdtType,
    roomId: string,
    refId: HexString,
    status: UpdateStatusCode,
  ): void {
    this.sendMessage(member, { type: MessageType.Ack, crdt, roomId, refId, status });
  }

  /** Aplica una actualización completa de un miembro con permiso de escritura y la releva. */
  private handleUpdate(
    member: Member,
    crdt: CrdtType,
    roomId: string,
    batchId: HexString,
    updates: Uint8Array[],
  ): void {
    const reply = (status: UpdateStatusCode) => this.ack(member, crdt, roomId, batchId, status);
    if (updates.some((update) => update.length > MAX_MESSAGE_SIZE)) {
      reply(UpdateStatusCode.PayloadTooLarge);
      return;
    }
    this.applyAndRelay(member, crdt, roomId, batchId, updates, reply);
  }

  private applyAndRelay(
    member: Member,
    crdt: CrdtType,
    roomId: string,
    batchId: HexString,
    updates: Uint8Array[],
    reply: (status: UpdateStatusCode) => void,
  ): void {
    const membership = member.memberships.get(roomKeyOf(roomId, crdt));
    if (membership === undefined || !canUpdate(membership)) {
      reply(UpdateStatusCode.PermissionDenied);
      return;
    }
    const { room } = membership;
    // Una importación fallida puede haber aplicado parte del lote: se marca para guardar igual.
    if (room.backend.persistent) room.dirty = true;
    try {
      room.backend.apply(updates, member);
    } catch (error) {
      this.logger.warn(`Actualización inválida en ${roomId}:`, error);
      reply(UpdateStatusCode.InvalidUpdate);
      return;
    }
    reply(UpdateStatusCode.Ok);
    if (updates.every((update) => update.length === 0)) return;
    for (const other of room.members) {
      if (other !== member) this.sendUpdates(other, crdt, roomId, updates, batchId);
    }
  }

  /** Manda actualizaciones a un miembro, en fragmentos las que no caben en un mensaje. */
  private sendUpdates(
    member: Member,
    crdt: CrdtType,
    roomId: string,
    updates: Uint8Array[],
    batchId: HexString,
  ): void {
    const total = updates.reduce((sum, update) => sum + update.length, 0);
    if (total <= FRAGMENT_LIMIT) {
      this.sendMessage(member, { type: MessageType.DocUpdate, crdt, roomId, updates, batchId });
      return;
    }
    updates.forEach((update, index) => {
      const id = index === 0 ? batchId : newBatchId();
      if (update.length <= FRAGMENT_LIMIT) {
        this.sendMessage(member, {
          type: MessageType.DocUpdate,
          crdt,
          roomId,
          updates: [update],
          batchId: id,
        });
        return;
      }
      const fragmentCount = Math.ceil(update.length / FRAGMENT_LIMIT);
      this.sendMessage(member, {
        type: MessageType.DocUpdateFragmentHeader,
        crdt,
        roomId,
        batchId: id,
        fragmentCount,
        totalSizeBytes: update.length,
      });
      for (let i = 0; i < fragmentCount; i++) {
        this.sendMessage(member, {
          type: MessageType.DocUpdateFragment,
          crdt,
          roomId,
          batchId: id,
          index: i,
          fragment: update.subarray(i * FRAGMENT_LIMIT, (i + 1) * FRAGMENT_LIMIT),
        });
      }
    });
  }

  private handleFragmentHeader(
    member: Member,
    message: {
      crdt: CrdtType;
      roomId: string;
      batchId: HexString;
      fragmentCount: number;
      totalSizeBytes: number;
    },
  ): void {
    const { crdt, roomId, batchId, fragmentCount, totalSizeBytes } = message;
    const roomKey = roomKeyOf(roomId, crdt);
    const reply = (status: UpdateStatusCode) => this.ack(member, crdt, roomId, batchId, status);
    const membership = member.memberships.get(roomKey);
    if (membership === undefined || !canUpdate(membership)) {
      reply(UpdateStatusCode.PermissionDenied);
      return;
    }
    const maxBytes = this.options.maxUpdateBytes ?? DEFAULT_MAX_UPDATE_BYTES;
    if (totalSizeBytes > maxBytes) {
      reply(UpdateStatusCode.PayloadTooLarge);
      return;
    }
    if (fragmentCount < 1 || fragmentCount > MAX_FRAGMENTS) {
      reply(UpdateStatusCode.InvalidUpdate);
      return;
    }

    const key = batchKeyOf(roomKey, batchId);
    const previous = member.fragments.get(key);
    if (previous !== undefined) clearTimeout(previous.timer);
    const timer = setTimeout(() => {
      member.fragments.delete(key);
      reply(UpdateStatusCode.FragmentTimeout);
    }, this.options.fragmentTimeoutMs ?? DEFAULT_FRAGMENT_TIMEOUT_MS);
    member.fragments.set(key, {
      roomKey,
      header: { fragmentCount, totalSizeBytes },
      parts: new Array<Uint8Array | undefined>(fragmentCount).fill(undefined),
      received: 0,
      timer,
    });
  }

  private handleFragment(
    member: Member,
    message: {
      crdt: CrdtType;
      roomId: string;
      batchId: HexString;
      index: number;
      fragment: Uint8Array;
    },
  ): void {
    const { crdt, roomId, batchId, index, fragment } = message;
    const reply = (status: UpdateStatusCode) => this.ack(member, crdt, roomId, batchId, status);
    const key = batchKeyOf(roomKeyOf(roomId, crdt), batchId);
    const batch = member.fragments.get(key);
    if (batch === undefined) {
      reply(UpdateStatusCode.FragmentTimeout);
      return;
    }
    const abort = (status: UpdateStatusCode) => {
      clearTimeout(batch.timer);
      member.fragments.delete(key);
      reply(status);
    };
    if (!Number.isInteger(index) || index < 0 || index >= batch.parts.length) {
      abort(UpdateStatusCode.InvalidUpdate);
      return;
    }
    if (batch.parts[index] === undefined) {
      batch.parts[index] = fragment;
      batch.received++;
    }
    if (batch.received < batch.parts.length) return;

    clearTimeout(batch.timer);
    member.fragments.delete(key);
    const data = new Uint8Array(batch.header.totalSizeBytes);
    let offset = 0;
    for (const part of batch.parts) {
      if (part === undefined || offset + part.length > data.length) {
        reply(UpdateStatusCode.InvalidUpdate);
        return;
      }
      data.set(part, offset);
      offset += part.length;
    }
    if (offset !== data.length) {
      reply(UpdateStatusCode.InvalidUpdate);
      return;
    }
    this.applyAndRelay(member, crdt, roomId, batchId, [data], reply);
  }

  // --- Salas: carga, guardado y descarga ----------------------------------------------------

  private acquire(roomId: string, crdt: CrdtType): Promise<Room> {
    const key = roomKeyOf(roomId, crdt);
    const existing = this.rooms.get(key);
    if (existing !== undefined) return Promise.resolve(existing);
    let pending = this.loading.get(key);
    if (pending === undefined) {
      pending = this.loadRoom(key, roomId, crdt).finally(() => this.loading.delete(key));
      this.loading.set(key, pending);
    }
    return pending;
  }

  private async loadRoom(key: string, roomId: string, crdt: CrdtType): Promise<Room> {
    let backend: RoomBackend;
    if (crdt === CrdtType.Loro) {
      const loro = new LoroBackend();
      const stored = await this.options.storage.load(roomId, crdt);
      if (stored !== null && stored.length > 0) loro.load(stored);
      backend = loro;
    } else {
      backend = new EphemeralBackend(
        this.options.ephemeralTimeoutMs ?? DEFAULT_EPHEMERAL_TIMEOUT_MS,
      );
    }
    const room: Room = {
      key,
      roomId,
      crdt,
      backend,
      members: new Set(),
      dirty: false,
      saving: Promise.resolve(),
      idleSince: Date.now(),
      disposed: false,
    };
    this.rooms.set(key, room);
    return room;
  }

  /** Guarda la sala si tiene cambios; los guardados de una misma sala van en cadena. */
  private saveRoom(room: Room): Promise<void> {
    if (!room.backend.persistent) return Promise.resolve();
    room.saving = room.saving.then(async () => {
      if (!room.dirty || room.disposed) return;
      room.dirty = false;
      try {
        await this.options.storage.save(room.roomId, room.crdt, room.backend.snapshot());
      } catch (error) {
        room.dirty = true;
        this.logger.error(`No se pudo guardar la sala ${room.roomId}:`, error);
      }
    });
    return room.saving;
  }

  private markIdleIfEmpty(room: Room): void {
    if (room.disposed || room.members.size > 0) return;
    room.idleSince = Date.now();
    void this.saveRoom(room);
    if ((this.options.idleUnloadMs ?? DEFAULT_IDLE_UNLOAD_MS) <= 0) void this.unload(room);
  }

  /** Descarga una sala sin miembros, después de guardarla. Si no se pudo guardar, la conserva. */
  private async unload(room: Room): Promise<void> {
    await this.saveRoom(room);
    if (room.disposed || room.members.size > 0 || room.dirty) return;
    this.dispose(room);
  }

  private dispose(room: Room): void {
    if (room.disposed) return;
    room.disposed = true;
    this.rooms.delete(room.key);
    room.members.clear();
    try {
      room.backend.dispose();
    } catch (error) {
      this.logger.warn('No se pudo liberar una sala:', error);
    }
  }

  private ensureTimer(): void {
    if (this.timer !== undefined) return;
    const interval = this.options.saveIntervalMs ?? DEFAULT_SAVE_INTERVAL_MS;
    this.timer = setInterval(() => void this.tick(), interval);
    (this.timer as { unref?: () => void }).unref?.();
  }

  private async tick(): Promise<void> {
    const idleAfter = this.options.idleUnloadMs ?? DEFAULT_IDLE_UNLOAD_MS;
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      await this.saveRoom(room);
      if (room.members.size === 0 && room.idleSince !== null && now - room.idleSince >= idleAfter) {
        await this.unload(room);
      }
    }
  }
}
