import { createId, isStamp } from '@oblicua-canvas/core';
import type { EphemeralStore } from 'loro-crdt';

/**
 * Presencia (H20, ADR 0037): quién está en el documento, dónde tiene el puntero, qué eligió y
 * qué parte de la página está mirando. Viaja por la sala efímera (`%EPH`) del servidor, sin
 * historial y con vencimiento: cada pestaña tiene su clave y la renueva cada pocos segundos.
 */

export interface PresencePoint {
  readonly x: number;
  readonly y: number;
}

/** Parte visible de la página, en sus coordenadas. */
export interface PresenceRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Reacción de la Pizarra (ADR 0066): un emoji que vuela desde un punto y desaparece. No se
 * guarda; cada una tiene su id, así los demás la muestran una sola vez.
 */
export interface PresenceReaction {
  readonly id: string;
  readonly emoji: string;
  readonly x: number;
  readonly y: number;
}

/**
 * Temporizador de la Pizarra (ADR 0068), compartido: manda el que se empezó (o se detuvo) más
 * tarde, sea de quien sea. `endsAt` es la hora de fin (ms desde 1970); `null`, detenido.
 */
export interface PresenceTimer {
  readonly id: string;
  readonly startedAt: number;
  readonly endsAt: number | null;
  readonly duration: number;
}

/** Votación de la Pizarra (ADR 0068): la abre una persona; manda la más reciente. */
export interface PresenceVoting {
  readonly id: string;
  readonly startedAt: number;
  /** Votos por persona. */
  readonly votes: number;
  readonly ended: boolean;
}

/** Los votos propios en una votación: un id por voto (puede repetirse). */
export interface PresenceVotes {
  readonly voting: string;
  readonly targets: readonly string[];
}

export interface PresenceState {
  readonly name: string;
  /** Color de su cursor y su selección (`#rrggbb`). */
  readonly color: string;
  /** Página que está mirando. */
  readonly page: string | null;
  /** Puntero sobre el lienzo, en coordenadas de esa página (`null` si está afuera). */
  readonly cursor: PresencePoint | null;
  readonly selection: readonly string[];
  readonly view: PresenceRect | null;
  /** La última reacción que lanzó (`null` si ninguna). */
  readonly reaction: PresenceReaction | null;
  readonly timer: PresenceTimer | null;
  readonly voting: PresenceVoting | null;
  readonly votes: PresenceVotes | null;
  /** Está presentando: los demás la siguen (spotlight). */
  readonly spotlight: boolean;
}

export interface Peer extends PresenceState {
  /** Clave de su pestaña. */
  readonly id: string;
  /** Color del texto sobre `color` (se calcula acá, no viaja). */
  readonly textColor: string;
}

/** Colores de la presencia, distinguibles sobre el lienzo claro y el oscuro. */
export const PRESENCE_COLORS = [
  '#ff5a5f',
  '#ff9f1c',
  '#2ec4b6',
  '#3d8bfd',
  '#b15cff',
  '#ff4fa3',
  '#16c172',
  '#f2c200',
  '#00b8d9',
  '#ff7a45',
] as const;

/** Color estable para una clave: la misma persona tiene el mismo color en todas las pestañas. */
export function presenceColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length] as string;
}

/** Luminancia relativa (WCAG) de un color `#rrggbb`. */
function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Texto legible sobre ese color (nombres y avatares): blanco o casi negro, el que contraste más. */
export function presenceTextColor(color: string): string {
  const background = luminance(color);
  const onWhite = 1.05 / (background + 0.05);
  const onDark = (background + 0.05) / (luminance('#14121a') + 0.05);
  return onWhite >= onDark ? '#ffffff' : '#14121a';
}

const MAX_NAME = 64;
const MAX_SELECTION = 500;
const PREFIX = 'oblicua-canvas:';

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function readPoint(value: unknown): PresencePoint | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as Record<string, unknown>;
  return finite(x) && finite(y) ? { x, y } : null;
}

/** Solo los emojis de la Pizarra, con un id corto y un punto válido. */
function readReaction(value: unknown): PresenceReaction | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, emoji, x, y } = value as Record<string, unknown>;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null;
  if (typeof emoji !== 'string' || !isStamp(emoji) || !finite(x) || !finite(y)) return null;
  return { id, emoji, x, y };
}

function readRect(value: unknown): PresenceRect | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y, width, height } = value as Record<string, unknown>;
  if (!finite(x) || !finite(y) || !finite(width) || !finite(height)) return null;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

/**
 * Lee el estado de otra pestaña. Cualquiera en la sala puede escribir en la presencia (también
 * quien solo ve), así que se valida todo y lo que no sirve se descarta.
 */
export function readPeer(id: string, value: unknown): Peer | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.name !== 'string') return undefined;
  const color =
    typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color)
      ? raw.color
      : presenceColor(id);
  const selection = Array.isArray(raw.selection)
    ? raw.selection
        .filter((item): item is string => typeof item === 'string')
        .slice(0, MAX_SELECTION)
    : [];
  return {
    id,
    name: raw.name.slice(0, MAX_NAME),
    color,
    textColor: presenceTextColor(color),
    page: typeof raw.page === 'string' ? raw.page : null,
    cursor: readPoint(raw.cursor),
    selection,
    view: readRect(raw.view),
    reaction: readReaction(raw.reaction),
    timer: readTimer(raw.timer),
    voting: readVoting(raw.voting),
    votes: readVotes(raw.votes),
    spotlight: raw.spotlight === true,
  };
}

const shortId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64;

function readTimer(value: unknown): PresenceTimer | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, startedAt, endsAt, duration } = value as Record<string, unknown>;
  if (!shortId(id) || !finite(startedAt) || !finite(duration)) return null;
  if (duration <= 0 || duration > 24 * 3600 * 1000) return null;
  if (endsAt !== null && !finite(endsAt)) return null;
  return { id, startedAt, endsAt: endsAt as number | null, duration };
}

function readVoting(value: unknown): PresenceVoting | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, startedAt, votes, ended } = value as Record<string, unknown>;
  if (!shortId(id) || !finite(startedAt) || !finite(votes)) return null;
  if (!Number.isInteger(votes) || votes < 1 || votes > 20) return null;
  return { id, startedAt, votes, ended: ended === true };
}

function readVotes(value: unknown): PresenceVotes | null {
  if (typeof value !== 'object' || value === null) return null;
  const { voting, targets } = value as Record<string, unknown>;
  if (!shortId(voting) || !Array.isArray(targets)) return null;
  return { voting, targets: targets.filter(shortId).slice(0, 20) };
}

export interface PresenceOptions {
  /** Clave de esta pestaña (por defecto, una nueva). */
  key?: string;
  /** Cada cuánto se renueva el estado propio para que no venza (por defecto 4 s). */
  heartbeatMs?: number;
  /**
   * Separación mínima entre envíos (por defecto 40 ms): los cambios seguidos se juntan y sale el
   * último. Además de limitar el tráfico del puntero, evita mandar dos estados en el mismo
   * milisegundo, que del otro lado se resolverían quedándose con el primero.
   */
  throttleMs?: number;
}

type Listener = (peers: readonly Peer[]) => void;

/** Presencia de esta pestaña y de las demás, sobre el `EphemeralStore` de una sala. */
export class Presence {
  readonly key: string;
  private readonly store: EphemeralStore;
  private state: PresenceState;
  private peerList: readonly Peer[] = [];
  private readonly listeners = new Set<Listener>();
  private readonly stopStore: () => void;
  private readonly heartbeat: ReturnType<typeof setInterval>;
  private disposed = false;
  private readonly throttleMs: number;
  private lastPublish = Number.NEGATIVE_INFINITY;
  private pending: ReturnType<typeof setTimeout> | undefined;

  constructor(
    store: EphemeralStore,
    initial: Pick<PresenceState, 'name'> & Partial<PresenceState>,
    options: PresenceOptions = {},
  ) {
    this.store = store;
    this.key = `${PREFIX}${options.key ?? createId()}`;
    this.state = {
      name: initial.name,
      color: initial.color ?? presenceColor(this.key),
      page: initial.page ?? null,
      cursor: initial.cursor ?? null,
      selection: initial.selection ?? [],
      view: initial.view ?? null,
      reaction: initial.reaction ?? null,
      timer: initial.timer ?? null,
      voting: initial.voting ?? null,
      votes: initial.votes ?? null,
      spotlight: initial.spotlight ?? false,
    };
    // Lo propio no cambia la lista de los demás (el puntero se mueve muchas veces por segundo).
    this.stopStore = store.subscribe((event) => {
      if (event.by !== 'local') this.refresh();
    });
    this.throttleMs = options.throttleMs ?? 40;
    this.publish();
    this.refresh();
    this.heartbeat = setInterval(() => this.schedule(), options.heartbeatMs ?? 4000);
  }

  /** Estado propio. */
  get local(): PresenceState {
    return this.state;
  }

  /** Las demás pestañas en la sala, en orden de llegada estable (por clave). */
  get peers(): readonly Peer[] {
    return this.peerList;
  }

  /** Cambia parte del estado propio y lo manda. */
  update(changes: Partial<PresenceState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...changes };
    this.schedule();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Se va de la sala: borra su estado (los demás lo dejan de ver enseguida). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.heartbeat);
    clearTimeout(this.pending);
    this.stopStore();
    this.store.delete(this.key);
    this.listeners.clear();
  }

  /** Manda el estado ahora o, si se mandó hace muy poco, apenas se pueda (una sola vez). */
  private schedule(): void {
    if (this.disposed || this.pending !== undefined) return;
    const wait = this.lastPublish + this.throttleMs - Date.now();
    if (wait <= 0) {
      this.publish();
      return;
    }
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this.publish();
    }, wait);
  }

  private publish(): void {
    if (this.disposed) return;
    this.lastPublish = Date.now();
    const { cursor, view, selection, reaction, timer, voting, votes, spotlight } = this.state;
    this.store.set(this.key, {
      name: this.state.name,
      color: this.state.color,
      page: this.state.page,
      cursor: cursor ? { x: cursor.x, y: cursor.y } : null,
      selection: [...selection],
      view: view ? { x: view.x, y: view.y, width: view.width, height: view.height } : null,
      reaction: reaction ? { ...reaction } : null,
      timer: timer ? { ...timer } : null,
      voting: voting ? { ...voting } : null,
      votes: votes ? { voting: votes.voting, targets: [...votes.targets] } : null,
      spotlight,
    });
  }

  private refresh(): void {
    const states = this.store.getAllStates() as Record<string, unknown>;
    const peers: Peer[] = [];
    for (const key of Object.keys(states).sort()) {
      if (key === this.key || !key.startsWith(PREFIX)) continue;
      const peer = readPeer(key, states[key]);
      if (peer) peers.push(peer);
    }
    this.peerList = peers;
    for (const listener of this.listeners) listener(peers);
  }
}
