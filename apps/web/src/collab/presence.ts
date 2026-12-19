import { msg } from '@lingui/core/macro';
import type { Session } from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import type { Camera, Viewport } from '@oblicua-canvas/renderer/camera';
import { visibleRect } from '@oblicua-canvas/renderer/camera';
import type { Peer, Presence, PresenceRect, RemoteConnection } from '@oblicua-canvas/sync';
import { create } from 'zustand';
import { useViewStore } from '../canvas/view-store';
import { capturing } from '../capture';
import { watchReactions } from '../whiteboard/reactions';
import { useSessionTools, watchSpotlight } from '../whiteboard/session-tools';

/**
 * Presencia en el editor (H20, ADR 0037): publica el puntero, la selección, la página y la
 * vista propias, guarda las de los demás y sigue a alguien. Sin cuentas, el nombre es el que
 * cada persona elige (se recuerda en el dispositivo); al principio, un animal de la región.
 */

const NAME_KEY = 'oblik.nombre';

const ANIMALS = [
  msg`Carpincho`,
  msg`Yaguareté`,
  msg`Hornero`,
  msg`Cóndor`,
  msg`Ñandú`,
  msg`Tucán`,
  msg`Puma`,
  msg`Vicuña`,
  msg`Pingüino`,
  msg`Colibrí`,
];

function randomName(): string {
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)] ?? ANIMALS[0];
  return animal ? i18n._(animal) : 'Oblicua Canvas';
}

/** Nombre propio: el guardado en el dispositivo o, la primera vez, uno al azar (y se guarda). */
export function localName(): string {
  try {
    const stored = localStorage.getItem(NAME_KEY)?.trim();
    if (stored) return stored;
    const name = randomName();
    localStorage.setItem(NAME_KEY, name);
    return name;
  } catch {
    return randomName();
  }
}

interface PresenceStoreState {
  /** Presencia de la sala del documento abierto, si está compartido. */
  presence: Presence | undefined;
  peers: readonly Peer[];
  name: string;
  color: string | undefined;
  textColor: string | undefined;
  /** Clave de la persona a la que se sigue. */
  following: string | undefined;
}

export const usePresenceStore = create<PresenceStoreState>(() => ({
  presence: undefined,
  peers: [],
  name: '',
  color: undefined,
  textColor: undefined,
  following: undefined,
}));

let stop: (() => void) | undefined;
/** Cada llamada a `startPresence` invalida las anteriores que todavía estén cargando. */
let generation = 0;

/** Empieza (o termina, sin conexión) la presencia del documento abierto. */
export async function startPresence(
  remote: RemoteConnection | undefined,
  session: Session | undefined,
): Promise<void> {
  const current = ++generation;
  stop?.();
  stop = undefined;
  usePresenceStore.setState({
    presence: undefined,
    peers: [],
    color: undefined,
    following: undefined,
  });
  // El navegador que captura para un agente no es una persona: no aparece en la sala.
  if (!remote || !session || capturing) return;

  const { Presence, presenceTextColor } = await import('@oblicua-canvas/sync');
  if (current !== generation) return;
  const view = () => {
    const { camera, viewport } = useViewStore.getState();
    return viewOf(camera, viewport);
  };
  const presence = new Presence(remote.presence, {
    name: localName(),
    page: session.currentPage,
    selection: session.selection,
    view: view(),
    // Lo que ya estaba corriendo antes de compartir (temporizador, votación) sigue para todos.
    timer: useSessionTools.getState().timer,
    voting: useSessionTools.getState().voting,
    votes: useSessionTools.getState().votes,
  });
  usePresenceStore.setState({
    presence,
    peers: presence.peers,
    name: presence.local.name,
    color: presence.local.color,
    textColor: presenceTextColor(presence.local.color),
  });

  const cleanups = [
    watchReactions(presence),
    watchSpotlight(presence, session),
    presence.subscribe((peers) => {
      const { following } = usePresenceStore.getState();
      const stillThere = following && peers.some((peer) => peer.id === following);
      usePresenceStore.setState({ peers, ...(stillThere ? {} : { following: undefined }) });
      followStep();
    }),
    session.onSelectionChange((selection, page) => presence.update({ selection, page })),
    useViewStore.subscribe((state, previous) => {
      if (state.camera === previous.camera && state.viewport === previous.viewport) return;
      presence.update({ view: viewOf(state.camera, state.viewport) });
      // Mover la vista a mano deja de seguir (como en Figma).
      if (!applyingFollow && state.camera !== previous.camera) stopFollowing();
    }),
  ];
  stop = () => {
    for (const cleanup of cleanups) cleanup();
    presence.dispose();
  };
}

function viewOf(camera: Camera, viewport: Viewport): PresenceRect | null {
  if (viewport.width <= 0 || viewport.height <= 0) return null;
  return visibleRect(camera, viewport);
}

/** Publica dónde está el puntero (coordenadas de la página), o que salió del lienzo. */
export function publishCursor(point: { x: number; y: number } | null): void {
  usePresenceStore.getState().presence?.update({ cursor: point });
}

/** Cambia el nombre propio: se recuerda en el dispositivo y lo ven los demás. */
export function setLocalName(name: string): void {
  const trimmed = name.trim().slice(0, 64);
  if (!trimmed) return;
  try {
    localStorage.setItem(NAME_KEY, trimmed);
  } catch {
    // Sin almacenamiento: vale para esta sesión.
  }
  usePresenceStore.getState().presence?.update({ name: trimmed });
  usePresenceStore.setState({ name: trimmed });
}

// ── Seguir a alguien ───────────────────────────────────────────────────────────

/** Mientras se acomoda la vista para seguir a alguien, ese cambio no corta el seguimiento. */
let applyingFollow = false;
let followSession: Session | undefined;

export function startFollowing(id: string, session: Session): void {
  followSession = session;
  usePresenceStore.setState({ following: id });
  followStep();
}

export function stopFollowing(): void {
  if (usePresenceStore.getState().following !== undefined) {
    usePresenceStore.setState({ following: undefined });
  }
}

/** Lleva la vista a la página y a la parte de la página que está mirando la persona seguida. */
function followStep(): void {
  const { following, peers } = usePresenceStore.getState();
  const peer = peers.find((candidate) => candidate.id === following);
  const session = followSession;
  const controller = useViewStore.getState().controller;
  if (!peer || !session || !controller) return;
  applyingFollow = true;
  try {
    if (peer.page && peer.page !== session.currentPage && session.doc.pages().includes(peer.page)) {
      session.setCurrentPage(peer.page);
    }
    if (peer.view && peer.page === session.currentPage) controller.showArea(peer.view);
  } finally {
    applyingFollow = false;
  }
}
