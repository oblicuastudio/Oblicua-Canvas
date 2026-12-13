import { createId, isStamp, type Stamp } from '@oblicua-canvas/core';
import type { Presence } from '@oblicua-canvas/sync';
import { create } from 'zustand';
import { usePresenceStore } from '../collab/presence';

/**
 * Reacciones de la Pizarra (ADR 0066): un emoji que vuela desde un punto y desaparece. No se
 * guardan en el documento; viajan por la presencia, así las ven todos los que están mirando
 * esa página.
 */

export interface FlyingReaction {
  key: string;
  emoji: Stamp;
  /** Punto de salida, en la página. */
  x: number;
  y: number;
  page: string;
  /** Quién la lanzó (los demás); sin esto, es propia. */
  name?: string;
  color?: string;
}

/** Cuánto dura una reacción en pantalla, en milisegundos. */
export const REACTION_LIFETIME = 1800;

export const useReactions = create<{ items: readonly FlyingReaction[] }>(() => ({ items: [] }));

function show(item: FlyingReaction): void {
  useReactions.setState((state) => ({ items: [...state.items, item] }));
  setTimeout(() => {
    useReactions.setState((state) => ({
      items: state.items.filter((other) => other.key !== item.key),
    }));
  }, REACTION_LIFETIME);
}

/** Lanza una reacción: se ve enseguida y, si el documento está compartido, la ven los demás. */
export function throwReaction(emoji: Stamp, point: { x: number; y: number }, page: string): void {
  const id = createId();
  show({ key: id, emoji, x: point.x, y: point.y, page });
  usePresenceStore.getState().presence?.update({
    reaction: { id, emoji, x: point.x, y: point.y },
  });
}

/** Muestra las reacciones nuevas de los demás (las que ya estaban al entrar, no). */
export function watchReactions(presence: Presence): () => void {
  const seen = new Map<string, string>();
  for (const peer of presence.peers) if (peer.reaction) seen.set(peer.id, peer.reaction.id);
  return presence.subscribe((peers) => {
    for (const peer of peers) {
      const reaction = peer.reaction;
      if (!reaction || seen.get(peer.id) === reaction.id) continue;
      seen.set(peer.id, reaction.id);
      if (!peer.page) continue;
      if (!isStamp(reaction.emoji)) continue;
      show({
        key: `${peer.id}:${reaction.id}`,
        emoji: reaction.emoji,
        x: reaction.x,
        y: reaction.y,
        page: peer.page,
        name: peer.name,
        color: peer.color,
      });
    }
  });
}
