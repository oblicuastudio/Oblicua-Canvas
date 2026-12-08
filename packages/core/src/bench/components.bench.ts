/**
 * Benchmarks de componentes (H18, cierre de la Fase 2): un componente de 21 nodos con 500
 * instancias (10.500 nodos). Miden cuánto cuesta un comando que cambia el componente (y se
 * propaga a las 500), uno que no lo toca, y crear una instancia. Se corren con `pnpm bench`.
 */
import { describe, expect, test } from 'vitest';
import { createNode, updateNodes } from '../commands/nodes';
import { createComponent, createInstance } from '../components/commands';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';

function setup() {
  const session = Session.fromFile(exampleFile(), {
    idGenerator: sequentialIds('b'),
    historyLimit: 10,
  });
  const frame = session.execute(createNode, {
    type: 'frame',
    parent: 'page00000001',
    props: { size: { width: 200, height: 200 } },
  });
  const children: string[] = [];
  for (let i = 0; i < 20; i++) {
    children.push(
      session.execute(createNode, {
        type: 'rectangle',
        parent: frame,
        props: { transform: [1, 0, 0, 1, i * 5, 0], size: { width: 10, height: 10 } },
      }),
    );
  }
  const component = session.execute(createComponent, { ids: [frame], name: 'C' });
  for (let i = 0; i < 500; i++) {
    session.execute(createInstance, { componentId: component, position: { x: i * 10, y: 500 } });
  }
  return { session, component, child: children[0] as string };
}

describe('componentes con 500 instancias', () => {
  test('cambiar el componente se propaga en menos de un cuadro (presupuesto: 16 ms)', async ({
    bench,
  }) => {
    const { session, child } = setup();
    let step = 0;
    const result = await bench('cambiar una propiedad del componente', () => {
      step++;
      session.execute(updateNodes, { ids: [child], props: { opacity: 0.5 + (step % 50) / 100 } });
    }).run();
    expect(result.latency.p50).toBeLessThan(16);
  });

  test('lo que no es del componente no paga la propagación', async ({ bench }) => {
    const { session, component } = setup();
    let step = 0;
    await bench.compare(
      bench('cambiar algo fuera del componente', () => {
        step++;
        session.execute(updateNodes, {
          ids: ['rect00000001'],
          props: { opacity: 0.5 + (step % 50) / 100 },
        });
      }),
      bench('crear y deshacer una instancia', () => {
        session.execute(createInstance, { componentId: component, position: { x: 0, y: 900 } });
        session.undo();
      }),
    );
  });
});
