/**
 * Tests de propiedades: secuencias aleatorias de comandos sobre el documento de ejemplo.
 * Verifican que las reglas del documento se cumplen siempre, que deshacer todo vuelve
 * exactamente al principio y que dos personas conectadas terminan con el mismo documento.
 */

import { jsonEqual, type OblikFile } from '@oblik/format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createNode,
  createPage,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  moveNodes,
  reorderNodes,
  translateNodes,
  ungroupNodes,
  updateNodes,
} from '../commands/nodes';
import { rotation } from '../geometry/matrix';
import { sequentialIds } from '../ids';
import { ModelError } from '../model/errors';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import { LoopbackHub } from '../testing/loopback';
import { Session } from './session';

const ratio = fc.double({ min: 0, max: 0.999, noNaN: true });
const picks = fc.array(ratio, { minLength: 1, maxLength: 3 });
const coord = fc.integer({ min: -200, max: 200 });

const intent = fc.oneof(
  fc.record({
    kind: fc.constant('create' as const),
    type: fc.constantFrom('rectangle', 'ellipse', 'frame', 'text', 'star' as const),
    parent: ratio,
    x: coord,
    y: coord,
    size: fc.integer({ min: 0, max: 300 }),
  }),
  fc.record({ kind: fc.constant('delete' as const), picks }),
  fc.record({
    kind: fc.constant('update' as const),
    pick: ratio,
    prop: fc.constantFrom('opacity', 'name', 'visible', 'transform', 'size'),
    value: ratio,
  }),
  fc.record({ kind: fc.constant('translate' as const), picks, dx: coord, dy: coord }),
  fc.record({ kind: fc.constant('move' as const), picks, parent: ratio, index: fc.nat(5) }),
  fc.record({ kind: fc.constant('duplicate' as const), picks }),
  fc.record({ kind: fc.constant('group' as const), container: ratio, picks }),
  fc.record({ kind: fc.constant('ungroup' as const), pick: ratio }),
  fc.record({
    kind: fc.constant('reorder' as const),
    picks,
    direction: fc.constantFrom('forward', 'backward', 'front', 'back' as const),
  }),
  fc.record({ kind: fc.constant('page' as const), switchTo: fc.option(ratio) }),
);
type Intent = typeof intent extends fc.Arbitrary<infer T> ? T : never;

/** Cuántas intenciones de cada tipo se aceptaron o se rechazaron (para no tener tests vacíos). */
const stats = new Map<string, { accepted: number; rejected: number }>();
function count(kind: string, accepted: boolean): void {
  const entry = stats.get(kind) ?? { accepted: 0, rejected: 0 };
  if (accepted) entry.accepted++;
  else entry.rejected++;
  stats.set(kind, entry);
}

function choose<T>(list: readonly T[], r: number): T | undefined {
  return list[Math.floor(r * list.length)];
}

/** Ejecuta una intención aleatoria. Devuelve `false` si el modelo la rechazó (sin cambios). */
function perform(session: Session, step: Intent): boolean {
  const doc = session.doc;
  const page = session.currentPage;
  const nodes = doc.descendants(page);
  const containers = [page, ...nodes.filter((id) => ['frame', 'group'].includes(doc.typeOf(id)))];
  const several = (rs: readonly number[]) =>
    rs.map((r) => choose(nodes, r)).filter((id): id is string => id !== undefined);

  const before = session.toFile();
  try {
    switch (step.kind) {
      case 'create':
        session.execute(createNode, {
          type: step.type,
          parent: choose(containers, step.parent) ?? page,
          props: {
            size: { width: step.size, height: step.size / 2 },
            transform: [1, 0, 0, 1, step.x, step.y],
          },
        } as Parameters<typeof createNode.run>[1]);
        break;
      case 'delete':
        session.execute(deleteNodes, { ids: several(step.picks) });
        break;
      case 'update': {
        const id = choose(nodes, step.pick);
        if (!id) return false;
        const value = {
          opacity: step.value,
          name: `n${step.value.toFixed(3)}`,
          visible: step.value > 0.5,
          transform: [...rotation(step.value * 6).slice(0, 4), step.value * 100, -step.value * 50],
          size: { width: step.value * 300, height: step.value * 100 },
        }[step.prop];
        const props =
          step.prop === 'size' && !('size' in doc.require(id))
            ? { name: 'x' }
            : { [step.prop]: value };
        session.execute(updateNodes, { ids: [id], props });
        break;
      }
      case 'translate':
        session.execute(translateNodes, { ids: several(step.picks), dx: step.dx, dy: step.dy });
        break;
      case 'move':
        session.execute(moveNodes, {
          ids: several(step.picks),
          parent: choose(containers, step.parent) ?? page,
          index: step.index,
        });
        break;
      case 'duplicate':
        session.execute(duplicateNodes, { ids: several(step.picks) });
        break;
      case 'group': {
        const container = choose(containers, step.container) ?? page;
        const children = doc.childrenOf(container);
        const ids = step.picks.map((r) => choose(children, r)).filter((id) => id !== undefined);
        session.execute(groupNodes, { ids });
        break;
      }
      case 'ungroup': {
        const groups = nodes.filter((id) => doc.typeOf(id) === 'group');
        const id = choose(groups, step.pick);
        if (id) session.execute(ungroupNodes, { ids: [id] });
        break;
      }
      case 'reorder':
        session.execute(reorderNodes, { ids: several(step.picks), direction: step.direction });
        break;
      case 'page':
        if (step.switchTo === null) session.execute(createPage, { name: 'Otra' });
        else session.setCurrentPage(choose(doc.pages(), step.switchTo) ?? page);
        break;
    }
    count(step.kind, true);
    return true;
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    count(step.kind, false);
    // Un comando rechazado no puede dejar cambios a medias.
    expect(jsonEqual(session.toFile(), before)).toBe(true);
    return false;
  }
}

const sequence = fc.array(intent, { minLength: 1, maxLength: 25 });

describe('propiedades del modelo', () => {
  it('las reglas del documento se cumplen después de cada comando', () => {
    fc.assert(
      fc.property(sequence, (steps) => {
        const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('p') });
        for (const step of steps) {
          perform(session, step);
          expect(checkInvariants(session.doc)).toEqual([]);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('deshacer todo vuelve exactamente al principio y rehacer todo, al final', () => {
    fc.assert(
      fc.property(sequence, (steps) => {
        const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('p') });
        const snapshots: OblikFile[] = [session.toFile()];
        for (const step of steps) {
          const undoable = session.history.undoCount;
          perform(session, step);
          if (session.history.undoCount > undoable) snapshots.push(session.toFile());
        }
        const final = session.toFile();

        for (let i = snapshots.length - 2; i >= 0; i--) {
          expect(session.undo()).toBe(true);
          expect(jsonEqual(session.toFile(), snapshots[i])).toBe(true);
          expect(checkInvariants(session.doc)).toEqual([]);
        }
        expect(session.undo()).toBe(false);
        while (session.redo()) {
          /* rehacer todo */
        }
        expect(jsonEqual(session.toFile(), final)).toBe(true);
      }),
      { numRuns: 150 },
    );
  });

  it('dos personas conectadas, con deshacer y rehacer cruzados, terminan iguales', () => {
    const step = fc.record({
      who: fc.boolean(),
      action: fc.oneof(
        { weight: 6, arbitrary: intent.map((i) => ({ type: 'do' as const, intent: i })) },
        { weight: 2, arbitrary: fc.constant({ type: 'undo' as const }) },
        { weight: 1, arbitrary: fc.constant({ type: 'redo' as const }) },
      ),
    });
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 30 }), (steps) => {
        const hub = new LoopbackHub();
        const a = Session.fromFile(exampleFile(), {
          idGenerator: sequentialIds('a'),
          backend: hub.connect(),
        });
        const b = Session.fromFile(exampleFile(), {
          idGenerator: sequentialIds('b'),
          backend: hub.connect(),
        });
        for (const { who, action } of steps) {
          const session = who ? a : b;
          if (action.type === 'do') perform(session, action.intent);
          else if (action.type === 'undo') session.undo();
          else session.redo();
          expect(jsonEqual(a.toFile(), b.toFile())).toBe(true);
          expect(checkInvariants(a.doc)).toEqual([]);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('las secuencias aleatorias ejercitan todos los comandos', () => {
    const kinds = [
      'create',
      'delete',
      'update',
      'translate',
      'move',
      'duplicate',
      'group',
      'ungroup',
      'reorder',
      'page',
    ];
    for (const kind of kinds) {
      const entry = stats.get(kind);
      expect(entry?.accepted ?? 0, `"${kind}" nunca se aceptó`).toBeGreaterThan(20);
    }
  });
});
