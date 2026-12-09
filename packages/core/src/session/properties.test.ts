/**
 * Tests de propiedades: secuencias aleatorias de comandos sobre el documento de ejemplo.
 * Verifican que las reglas del documento se cumplen siempre, que deshacer todo vuelve
 * exactamente al principio y que dos personas conectadas terminan con el mismo documento.
 */

import { jsonEqual, type OblicuaFile } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { exampleFile } from '../testing/fixtures';
import { type Intent, intentArbitrary, performIntent } from '../testing/intents';
import { checkInvariants } from '../testing/invariants';
import { LoopbackHub } from '../testing/loopback';
import { Session } from './session';

const intent = intentArbitrary;

/** Cuántas intenciones de cada tipo se aceptaron o se rechazaron (para no tener tests vacíos). */
const stats = new Map<string, { accepted: number; rejected: number }>();

function perform(session: Session, step: Intent): boolean {
  const result = performIntent(session, step);
  const entry = stats.get(step.kind) ?? { accepted: 0, rejected: 0 };
  entry[result]++;
  stats.set(step.kind, entry);
  return result === 'accepted';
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
        const snapshots: OblicuaFile[] = [session.toFile()];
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
      'deletePage',
    ];
    for (const kind of kinds) {
      const entry = stats.get(kind);
      expect(entry?.accepted ?? 0, `"${kind}" nunca se aceptó`).toBeGreaterThan(20);
    }
  });
});
