import {
  applyToPoint,
  defineCommand,
  invert,
  type NodeId,
  type Session,
  shapeTextOf,
  stickyParts,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';

/** Lo que se lee de un objeto votado: lo escrito en la nota o forma, o su nombre. */
export function votedLabel(doc: Session['doc'], id: NodeId): string {
  if (!doc.has(id)) return '';
  const content = stickyParts(doc, id)?.content ?? shapeTextOf(doc, id);
  const text = content ? (doc.require(content) as NodePropsOf<'text'>).characters.trim() : '';
  return text || doc.require(id).name;
}

const BADGE = 32;
const VIOLET = { r: 0.486, g: 0.361, b: 1, a: 1 };

/**
 * Deja los resultados de una votación en la pizarra (ADR 0068): un círculo violeta con la
 * cantidad de votos en la esquina de arriba a la izquierda de cada objeto votado. Un solo paso del historial.
 */
export const placeVoteResults = defineCommand<{ totals: readonly [NodeId, number][] }, NodeId[]>({
  id: 'voting.results',
  run(ctx, args) {
    const { tx, doc } = ctx;
    const created: NodeId[] = [];
    for (const [id, count] of args.totals) {
      const box = doc.has(id) ? doc.worldBounds(id) : undefined;
      if (!box) continue;
      const parent = doc.parentOf(id) ?? ctx.currentPage;
      const toParent = invert(doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
      const corner = applyToPoint(toParent, {
        // Arriba a la izquierda: la otra esquina es la de los sellos.
        x: box.x - BADGE / 2,
        y: box.y - BADGE / 2,
      });
      const group = tx.create(
        'group',
        {
          name: count === 1 ? '1 voto' : `${count} votos`,
          transform: [1, 0, 0, 1, Math.round(corner.x), Math.round(corner.y)],
          pluginData: { 'oblicua.pizarra': { votos: String(count) } },
        },
        parent,
      );
      tx.create(
        'ellipse',
        {
          name: 'Círculo',
          size: { width: BADGE, height: BADGE },
          fills: [{ type: 'solid', color: VIOLET }],
          strokes: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
          strokeWeight: 2,
          strokeAlign: 'outside',
        },
        group,
      );
      tx.create(
        'text',
        {
          name: String(count),
          characters: String(count),
          size: { width: BADGE, height: BADGE },
          autoResize: 'none',
          locked: true,
          fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
          style: { fontSize: 15, fontWeight: 800, textAlign: 'center', verticalAlign: 'center' },
        },
        group,
      );
      created.push(group);
    }
    return created;
  },
});
