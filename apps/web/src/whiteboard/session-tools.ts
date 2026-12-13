import { createId, type NodeId, type Session } from '@oblicua-canvas/core';
import type {
  Peer,
  Presence,
  PresenceTimer,
  PresenceVotes,
  PresenceVoting,
} from '@oblicua-canvas/sync';
import { create } from 'zustand';
import { startFollowing, stopFollowing, usePresenceStore } from '../collab/presence';

/**
 * Herramientas de la sesión de la Pizarra (ADR 0068), como las de FigJam: temporizador,
 * votación y spotlight. No se guardan en el documento: viajan por la presencia, y sin compartir
 * funcionan para quien las usa (salvo el spotlight). Entre lo propio y lo de los demás manda lo
 * más reciente (`startedAt`), así cualquiera puede empezar, sumar tiempo o terminar.
 */

interface LocalTools {
  timer: PresenceTimer | null;
  voting: PresenceVoting | null;
  votes: PresenceVotes | null;
  spotlight: boolean;
  /** Resultados de votación que ya se cerraron (por id). */
  dismissed: readonly string[];
}

export const useSessionTools = create<LocalTools>(() => ({
  timer: null,
  voting: null,
  votes: null,
  spotlight: false,
  dismissed: [],
}));

function publish(changes: Partial<Omit<LocalTools, 'dismissed'>>): void {
  useSessionTools.setState(changes);
  usePresenceStore.getState().presence?.update(changes);
}

function latest<T extends { startedAt: number }>(items: readonly (T | null)[]): T | null {
  let best: T | null = null;
  for (const item of items) if (item && (!best || item.startedAt > best.startedAt)) best = item;
  return best;
}

// ── Temporizador ───────────────────────────────────────────────────────────────

/** El temporizador que manda: el propio o el de alguien más, el más reciente. */
export function currentTimer(local: LocalTools, peers: readonly Peer[]): PresenceTimer | null {
  return latest([local.timer, ...peers.map((peer) => peer.timer)]);
}

export function useTimer(): PresenceTimer | null {
  const local = useSessionTools();
  const peers = usePresenceStore((state) => state.peers);
  return currentTimer(local, peers);
}

function activeTimer(): PresenceTimer | null {
  return currentTimer(useSessionTools.getState(), usePresenceStore.getState().peers);
}

export function startTimer(duration: number): void {
  const now = Date.now();
  publish({ timer: { id: createId(), startedAt: now, endsAt: now + duration, duration } });
}

/** Suma tiempo al que está corriendo (o empieza uno de ese largo). */
export function addTime(amount: number): void {
  const timer = activeTimer();
  const now = Date.now();
  if (!timer?.endsAt || timer.endsAt <= now) {
    startTimer(amount);
    return;
  }
  publish({
    timer: {
      ...timer,
      startedAt: now,
      endsAt: timer.endsAt + amount,
      duration: timer.duration + amount,
    },
  });
}

export function stopTimer(): void {
  const timer = activeTimer();
  if (!timer) return;
  publish({ timer: { ...timer, startedAt: Date.now(), endsAt: null } });
}

// ── Votación ───────────────────────────────────────────────────────────────────

export interface VotingState {
  voting: PresenceVoting;
  /** Mis votos (un id por voto). */
  mine: readonly string[];
  remaining: number;
  /** Votos de todos, por objeto. */
  totals: Map<string, number>;
  dismissed: boolean;
}

export function currentVoting(local: LocalTools, peers: readonly Peer[]): VotingState | null {
  const voting = latest([local.voting, ...peers.map((peer) => peer.voting)]);
  if (!voting) return null;
  const mine = local.votes?.voting === voting.id ? local.votes.targets : [];
  const totals = new Map<string, number>();
  for (const votes of [local.votes, ...peers.map((peer) => peer.votes)]) {
    if (votes?.voting !== voting.id) continue;
    for (const target of votes.targets) totals.set(target, (totals.get(target) ?? 0) + 1);
  }
  return {
    voting,
    mine,
    remaining: Math.max(0, voting.votes - mine.length),
    totals,
    dismissed: local.dismissed.includes(voting.id),
  };
}

export function useVoting(): VotingState | null {
  const local = useSessionTools();
  const peers = usePresenceStore((state) => state.peers);
  return currentVoting(local, peers);
}

function activeVoting(): VotingState | null {
  return currentVoting(useSessionTools.getState(), usePresenceStore.getState().peers);
}

/** ¿Se está votando ahora? (Mientras tanto, un clic en una nota o forma es un voto.) */
export function votingOpen(): boolean {
  const state = activeVoting();
  return state !== null && !state.voting.ended;
}

export function startVoting(votes: number): void {
  const id = createId();
  publish({
    voting: { id, startedAt: Date.now(), votes, ended: false },
    votes: { voting: id, targets: [] },
  });
}

export function endVoting(): void {
  const state = activeVoting();
  if (!state || state.voting.ended) return;
  publish({ voting: { ...state.voting, startedAt: Date.now(), ended: true } });
}

/** Un voto para el objeto (o, con `remove`, saca uno de los propios). Devuelve si cambió. */
export function castVote(target: NodeId, remove = false): boolean {
  const state = activeVoting();
  if (!state || state.voting.ended) return false;
  const mine = [...state.mine];
  if (remove) {
    const index = mine.lastIndexOf(target);
    if (index === -1) return false;
    mine.splice(index, 1);
  } else {
    if (state.remaining <= 0) return false;
    mine.push(target);
  }
  publish({ votes: { voting: state.voting.id, targets: mine } });
  return true;
}

export function dismissResults(): void {
  const state = activeVoting();
  if (!state) return;
  useSessionTools.setState((local) => ({ dismissed: [...local.dismissed, state.voting.id] }));
}

// ── Spotlight ──────────────────────────────────────────────────────────────────

export function setSpotlight(on: boolean): void {
  if (on) stopFollowing();
  publish({ spotlight: on });
}

/**
 * Cuando alguien empieza a presentar, se lo sigue (como el spotlight de FigJam); cuando deja,
 * se deja de seguirlo. Mover la vista a mano corta el seguimiento, como siempre.
 */
export function watchSpotlight(presence: Presence, session: Session): () => void {
  const presenting = new Set(
    presence.peers.filter((peer) => peer.spotlight).map((peer) => peer.id),
  );
  return presence.subscribe((peers) => {
    for (const peer of peers) {
      const was = presenting.has(peer.id);
      if (peer.spotlight && !was) {
        presenting.add(peer.id);
        if (!useSessionTools.getState().spotlight) startFollowing(peer.id, session);
      } else if (!peer.spotlight && was) {
        presenting.delete(peer.id);
        if (usePresenceStore.getState().following === peer.id) stopFollowing();
      }
    }
    for (const id of [...presenting]) {
      if (!peers.some((peer) => peer.id === id)) presenting.delete(id);
    }
  });
}
