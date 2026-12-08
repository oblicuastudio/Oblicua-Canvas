import { describe, expect, it } from 'vitest';
import { createNode, updateNodes } from '../commands/nodes';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import { createComponent, createInstance } from './commands';
import {
  addVariant,
  bindComponentProperty,
  combineAsVariants,
  setComponentProperty,
  setInstanceProperty,
} from './variant-commands';
import { findVariant, formatVariantName, parseVariantName, variantProperties } from './variants';

const PAGE = 'page00000001';
const solid = (r: number, g: number, b: number) => ({
  type: 'solid' as const,
  color: { r, g, b, a: 1 },
});

/** Un componente con un fondo y un texto. */
function component(session: Session, name: string, x: number, color: ReturnType<typeof solid>) {
  const frame = session.execute(createNode, {
    type: 'frame',
    parent: PAGE,
    props: { name, transform: [1, 0, 0, 1, x, 0], size: { width: 100, height: 40 } },
  });
  session.execute(createNode, {
    type: 'rectangle',
    parent: frame,
    props: { name: 'Fondo', size: { width: 100, height: 40 }, fills: [color] },
  });
  session.execute(createNode, {
    type: 'text',
    parent: frame,
    props: { name: 'Texto', characters: 'Hola', size: { width: 40, height: 20 } },
  });
  return session.execute(createComponent, { ids: [frame], name: 'Componente' });
}

function setup() {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('v') });
  const primary = component(session, 'Estado=Normal, Tamaño=Chico', 1000, solid(0, 0, 1));
  const hover = component(session, 'Estado=Activo, Tamaño=Chico', 1200, solid(1, 0, 0));
  const set = session.execute(combineAsVariants, {
    ids: [primary, hover],
    name: 'Botón',
    propertyName: 'Propiedad 1',
  });
  const instance = session.execute(createInstance, {
    componentId: primary,
    position: { x: 1000, y: 500 },
  });
  const childNamed = (parent: string, name: string) =>
    session.doc.childrenOf(parent).find((id) => session.doc.get(id)?.name === name) as string;
  return { session, set, primary, hover, instance, childNamed };
}

describe('nombres de variantes', () => {
  it('se leen y se escriben como en Figma', () => {
    expect(parseVariantName('Tamaño=Grande, Estado = Activo, suelto')).toEqual({
      Tamaño: 'Grande',
      Estado: 'Activo',
    });
    expect(formatVariantName({ A: 'x', B: 'y' })).toBe('A=x, B=y');
  });
});

describe('variantes', () => {
  it('combinar arma un conjunto con margen y propiedades sacadas de los nombres', () => {
    const { session, set, primary, hover } = setup();
    const doc = session.doc;
    expect(doc.require(set)).toMatchObject({ type: 'componentSet', name: 'Botón' });
    expect(doc.childrenOf(set)).toEqual([primary, hover]);
    expect(doc.worldBounds(primary)).toMatchObject({ x: 1000, y: 0 });
    expect(Object.fromEntries(variantProperties(doc, set))).toEqual({
      Estado: ['Normal', 'Activo'],
      Tamaño: ['Chico'],
    });
    expect(findVariant(doc, set, { Estado: 'Activo', Tamaño: 'Chico' })).toBe(hover);
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('cambiar de variante conserva los cambios de capas con el mismo nombre', () => {
    const { session, instance, hover, childNamed } = setup();
    const doc = session.doc;
    session.execute(updateNodes, {
      ids: [childNamed(instance, 'Texto')],
      props: { characters: 'Enviar' },
    });
    session.execute(setInstanceProperty, { id: instance, name: 'Estado', value: 'Activo' });
    expect(doc.require(instance)).toMatchObject({ componentId: hover });
    expect(doc.require(childNamed(instance, 'Fondo'))).toMatchObject({
      fills: [{ color: { r: 1 } }],
    });
    expect(doc.require(childNamed(instance, 'Texto'))).toMatchObject({
      characters: 'Enviar',
      overrides: ['characters'],
    });
  });

  it('agregar una variante copia la última debajo, con otro valor', () => {
    const { session, set, hover } = setup();
    const variant = session.execute(addVariant, { id: set, value: 'Deshabilitado' });
    const doc = session.doc;
    expect(doc.require(variant)).toMatchObject({
      type: 'component',
      name: 'Estado=Deshabilitado, Tamaño=Chico',
    });
    expect(doc.childrenOf(variant)).toHaveLength(2);
    expect(doc.worldBounds(variant)?.y).toBeGreaterThan(doc.worldBounds(hover)?.y ?? 0);
  });
});

describe('propiedades de componente', () => {
  it('una booleana muestra u oculta y una de texto cambia el texto, en cada instancia', () => {
    const { session, set, primary, instance, childNamed } = setup();
    const doc = session.doc;
    session.execute(setComponentProperty, {
      componentId: set,
      name: 'Con fondo',
      definition: { type: 'boolean', defaultValue: true },
    });
    session.execute(setComponentProperty, {
      componentId: primary,
      name: 'Etiqueta',
      definition: { type: 'text', defaultValue: 'Hola' },
    });
    session.execute(bindComponentProperty, {
      ids: [childNamed(primary, 'Fondo')],
      key: 'visible',
      name: 'Con fondo',
    });
    session.execute(bindComponentProperty, {
      ids: [childNamed(primary, 'Texto')],
      key: 'characters',
      name: 'Etiqueta',
    });
    expect(doc.require(childNamed(instance, 'Fondo'))).toMatchObject({
      propertyRefs: { visible: 'Con fondo' },
    });

    session.execute(setInstanceProperty, { id: instance, name: 'Con fondo', value: false });
    session.execute(setInstanceProperty, { id: instance, name: 'Etiqueta', value: 'Comprar' });
    expect(doc.require(childNamed(instance, 'Fondo'))).toMatchObject({ visible: false });
    const label = doc.require(childNamed(instance, 'Texto'));
    expect(label).toMatchObject({ characters: 'Comprar' });
    // No son overrides: los maneja la propiedad.
    expect('overrides' in label ? label.overrides : undefined).toBeUndefined();

    // Renombrar la propiedad mantiene el vínculo; borrarla lo suelta.
    session.execute(setComponentProperty, {
      componentId: set,
      name: 'Mostrar fondo',
      previousName: 'Con fondo',
      definition: { type: 'boolean', defaultValue: true },
    });
    expect(doc.require(childNamed(primary, 'Fondo'))).toMatchObject({
      propertyRefs: { visible: 'Mostrar fondo' },
    });
    session.execute(setComponentProperty, { componentId: set, name: 'Etiqueta' });
    expect(doc.require(childNamed(primary, 'Texto'))).toMatchObject({ propertyRefs: {} });
  });

  it('una de intercambio cambia el componente de una instancia anidada', () => {
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('s') });
    const star = component(session, 'Estrella', 0, solid(1, 1, 0));
    const heart = component(session, 'Corazón', 200, solid(1, 0, 0));
    const card = session.execute(createNode, {
      type: 'frame',
      parent: PAGE,
      props: {
        name: 'Tarjeta',
        transform: [1, 0, 0, 1, 500, 0],
        size: { width: 200, height: 200 },
      },
    });
    const icon = session.execute(createInstance, { componentId: star, parent: card });
    const cardComponent = session.execute(createComponent, { ids: [card], name: 'Componente' });
    session.execute(setComponentProperty, {
      componentId: cardComponent,
      name: 'Ícono',
      definition: { type: 'instance-swap', defaultValue: star },
    });
    session.execute(bindComponentProperty, { ids: [icon], key: 'componentId', name: 'Ícono' });
    const instance = session.execute(createInstance, { componentId: cardComponent });
    session.execute(setInstanceProperty, { id: instance, name: 'Ícono', value: heart });
    const nested = session.doc.childrenOf(instance)[0] as string;
    expect(session.doc.require(nested)).toMatchObject({ type: 'instance', componentId: heart });
    const background = session.doc.childrenOf(nested)[0] as string;
    expect(session.doc.require(background)).toMatchObject({ fills: [{ color: { r: 1, g: 0 } }] });
    expect(checkInvariants(session.doc)).toEqual([]);
  });
});
