/**
 * Benchmarks del modelo con un documento de 10.002 nodos (100 marcos × 99 formas).
 * Presupuestos (docs/arquitectura.md §5): transacción de 1.000 parches < 8 ms (mediana).
 * Vitest los corre aparte de los tests: `pnpm bench`.
 */
import { parseOblicuaJson, serializeOblicuaJson } from '@oblicua-canvas/format';
import { describe, expect, test } from 'vitest';
import { translateNodes, updateNodes } from '../commands/nodes';
import { sequentialIds } from '../ids';
import { DocumentStore } from '../model/store';
import { Session } from '../session/session';
import { makeSyntheticFile } from '../testing/synthetic';

const file = makeSyntheticFile(10_000);
const json = serializeOblicuaJson(file);

function editableSession() {
  const session = Session.fromFile(file, { idGenerator: sequentialIds('b'), historyLimit: 100 });
  const shapes = [...session.doc.ids()]
    .filter((id) => session.doc.typeOf(id) === 'rectangle')
    .slice(0, 1000);
  return { session, shapes };
}

describe('documento de 10.000 nodos', () => {
  test('leer y validar el JSON', async ({ bench }) => {
    await bench('parseOblicuaJson', () => {
      parseOblicuaJson(json);
    }).run();
  });

  test('abrir en el modelo y calcular todas las cajas', async ({ bench }) => {
    await bench.compare(
      bench('Session.fromFile', () => {
        Session.fromFile(file);
      }),
      bench('fromFile + worldBounds de todos', () => {
        const doc = DocumentStore.fromFile(file);
        for (const id of doc.ids()) doc.worldBounds(id);
      }),
    );
  });

  test('transacción de 1.000 cambios de propiedad (presupuesto: 8 ms)', async ({ bench }) => {
    const { session, shapes } = editableSession();
    let flip = false;
    const result = await bench('1.000 cambios de opacidad', () => {
      flip = !flip;
      session.execute(updateNodes, { ids: shapes, props: { opacity: flip ? 0.5 : 1 } });
    }).run();
    expect(result.latency.p50).toBeLessThan(8);
  });

  test('desplazar, deshacer y rehacer 1.000 nodos', async ({ bench }) => {
    const { session, shapes } = editableSession();
    session.execute(translateNodes, { ids: shapes, dx: 1, dy: 0 });
    await bench.compare(
      bench('desplazar 1.000 nodos', () => {
        session.execute(translateNodes, { ids: shapes, dx: 1, dy: 0 });
      }),
      bench('deshacer + rehacer', () => {
        session.undo();
        session.redo();
      }),
    );
  });

  test('guardar el modelo como JSON', async ({ bench }) => {
    const { session } = editableSession();
    await bench('toFile + serializeOblicuaJson', () => {
      serializeOblicuaJson(session.toFile());
    }).run();
  });
});
