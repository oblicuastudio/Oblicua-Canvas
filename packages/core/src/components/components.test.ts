import { describe, expect, it } from 'vitest';
import { createNode, deleteNodes, duplicateNodes, updateNodes } from '../commands/nodes';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import {
  createComponent,
  createInstance,
  detachInstance,
  resetInstance,
  swapInstance,
} from './commands';

const PAGE = 'page00000001';
const solid = (r: number, g: number, b: number) => ({
  type: 'solid' as const,
  color: { r, g, b, a: 1 },
});

/** Un componente "Botón" de 120 × 40 con un fondo y un texto, y una instancia suya. */
function button() {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('c') });
  const frame = session.execute(createNode, {
    type: 'frame',
    parent: PAGE,
    props: { name: 'Botón', transform: [1, 0, 0, 1, 1000, 0], size: { width: 120, height: 40 } },
  });
  const background = session.execute(createNode, {
    type: 'rectangle',
    parent: frame,
    props: { name: 'Fondo', size: { width: 120, height: 40 }, fills: [solid(0, 0, 1)] },
  });
  const label = session.execute(createNode, {
    type: 'text',
    parent: frame,
    props: {
      name: 'Texto',
      characters: 'Aceptar',
      transform: [1, 0, 0, 1, 10, 10],
      size: { width: 60, height: 20 },
    },
  });
  const component = session.execute(createComponent, { ids: [frame], name: 'Componente' });
  const instance = session.execute(createInstance, {
    componentId: component,
    position: { x: 1000, y: 100 },
  });
  const copyOf = (source: string) =>
    session.doc
      .descendants(instance)
      .find(
        (id) => (session.doc.get(id) as { componentRef?: string }).componentRef === source,
      ) as string;
  return { session, component, instance, background, label, copyOf };
}

describe('componentes e instancias', () => {
  it('un marco pasa a ser componente con sus hijos; la instancia copia todo', () => {
    const { session, component, instance, background, copyOf } = button();
    const doc = session.doc;
    expect(doc.require(component)).toMatchObject({ type: 'component', name: 'Botón' });
    expect(doc.childrenOf(component)).toHaveLength(2);
    expect(doc.require(instance)).toMatchObject({
      type: 'instance',
      componentId: component,
      name: 'Botón',
      transform: [1, 0, 0, 1, 1000, 100],
      size: { width: 120, height: 40 },
    });
    expect(doc.require(copyOf(background))).toMatchObject({
      type: 'rectangle',
      name: 'Fondo',
      fills: [{ color: { b: 1 } }],
    });
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('los cambios del componente llegan a la instancia, salvo lo que se cambió en ella', () => {
    const { session, instance, background, label, copyOf } = button();
    const doc = session.doc;
    session.execute(updateNodes, { ids: [copyOf(label)], props: { characters: 'Cancelar' } });
    expect(doc.require(copyOf(label))).toMatchObject({ overrides: ['characters'] });

    session.execute(updateNodes, { ids: [background], props: { fills: [solid(1, 0, 0)] } });
    session.execute(updateNodes, { ids: [label], props: { characters: 'OK', opacity: 0.5 } });
    expect(doc.require(copyOf(background))).toMatchObject({ fills: [{ color: { r: 1, b: 0 } }] });
    // El texto cambiado se queda; la opacidad, que no se tocó, se actualiza.
    expect(doc.require(copyOf(label))).toMatchObject({ characters: 'Cancelar', opacity: 0.5 });

    // Deshacer el cambio del componente también lo deshace en la instancia.
    session.undo();
    expect(doc.require(copyOf(label))).toMatchObject({ opacity: 1 });

    // Restablecer vuelve a ser igual al componente.
    session.execute(resetInstance, { ids: [instance] });
    expect(doc.require(copyOf(label))).toMatchObject({ characters: 'Aceptar', overrides: [] });
  });

  it('agregar y borrar capas del componente cambia las instancias', () => {
    const { session, component, instance, background } = button();
    const doc = session.doc;
    const icon = session.execute(createNode, {
      type: 'ellipse',
      parent: component,
      props: { size: { width: 10, height: 10 } },
    });
    expect(doc.childrenOf(instance)).toHaveLength(3);
    expect(
      (doc.get(doc.childrenOf(instance)[2] as string) as { componentRef?: string }).componentRef,
    ).toBe(icon);
    session.execute(deleteNodes, { ids: [background] });
    expect(doc.childrenOf(instance)).toHaveLength(2);
  });

  it('dentro de una instancia no se agregan ni borran capas, pero se ocultan', () => {
    const { session, instance, background, copyOf } = button();
    expect(() =>
      session.execute(createNode, {
        type: 'rectangle',
        parent: instance,
        props: { size: { width: 1, height: 1 } },
      }),
    ).toThrow(/instancia/);
    expect(() => session.execute(deleteNodes, { ids: [copyOf(background)] })).toThrow(/ocultar/);
    session.execute(updateNodes, { ids: [copyOf(background)], props: { visible: false } });
    expect(session.doc.require(copyOf(background))).toMatchObject({
      visible: false,
      overrides: ['visible'],
    });
  });

  it('duplicar un componente crea una instancia; desacoplar la vuelve un marco', () => {
    const { session, component, background } = button();
    const doc = session.doc;
    const [copy] = session.execute(duplicateNodes, { ids: [component] });
    expect(doc.require(copy as string)).toMatchObject({ type: 'instance', componentId: component });
    const [frame] = session.execute(detachInstance, { ids: [copy as string] });
    expect(doc.require(frame as string)).toMatchObject({ type: 'frame', name: 'Botón' });
    const child = doc.childrenOf(frame as string)[0] as string;
    session.execute(updateNodes, { ids: [background], props: { opacity: 0.2 } });
    expect(doc.require(child)).toMatchObject({ opacity: 1, componentRef: '' });
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('una instancia dentro de otro componente propaga en cadena', () => {
    const { session, component, background } = button();
    const doc = session.doc;
    const card = session.execute(createNode, {
      type: 'frame',
      parent: PAGE,
      props: {
        name: 'Tarjeta',
        transform: [1, 0, 0, 1, 2000, 0],
        size: { width: 300, height: 200 },
      },
    });
    session.execute(createInstance, {
      componentId: component,
      parent: card,
      position: { x: 10, y: 10 },
    });
    const cardComponent = session.execute(createComponent, { ids: [card], name: 'Componente' });
    const outer = session.execute(createInstance, { componentId: cardComponent });
    session.execute(updateNodes, { ids: [background], props: { cornerRadius: 8 } });
    const rectangles = doc
      .descendants(outer)
      .filter((id) => doc.typeOf(id) === 'rectangle')
      .map((id) => doc.require(id));
    expect(rectangles).toHaveLength(1);
    expect(rectangles[0]).toMatchObject({ cornerRadius: 8 });
  });

  it('intercambiar una instancia la rehace desde otro componente, en su lugar', () => {
    const { session, instance } = button();
    const other = session.execute(createNode, {
      type: 'frame',
      parent: PAGE,
      props: { name: 'Ícono', size: { width: 24, height: 24 } },
    });
    const icon = session.execute(createComponent, { ids: [other], name: 'Componente' });
    const [swapped] = session.execute(swapInstance, { ids: [instance], componentId: icon });
    expect(session.doc.require(swapped as string)).toMatchObject({
      componentId: icon,
      name: 'Ícono',
      transform: [1, 0, 0, 1, 1000, 100],
    });
    expect(swapped).toBe(instance);
    expect(session.doc.childrenOf(instance)).toHaveLength(0);
  });
});
