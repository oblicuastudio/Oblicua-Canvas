import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  canContain,
  isContainerType,
  parseNodeProps,
  parsePropertyValue,
  propertySchema,
} from './catalog';

describe('contención', () => {
  it('el documento solo contiene páginas', () => {
    expect(canContain('document', 'page')).toBe(true);
    expect(canContain('document', 'frame')).toBe(false);
  });

  it('páginas, marcos y grupos contienen nodos de escena pero no páginas', () => {
    for (const parent of ['page', 'frame', 'group'] as const) {
      expect(canContain(parent, 'rectangle')).toBe(true);
      expect(canContain(parent, 'frame')).toBe(true);
      expect(canContain(parent, 'page')).toBe(false);
    }
  });

  it('las formas no contienen nada', () => {
    expect(isContainerType('rectangle')).toBe(false);
    expect(isContainerType('text')).toBe(false);
    expect(isContainerType('frame')).toBe(true);
  });
});

describe('propiedades', () => {
  it('completa los valores por defecto al crear un nodo', () => {
    const rect = parseNodeProps('rectangle', { id: 'r1', size: { width: 10, height: 20 } });
    expect(rect).toMatchObject({
      id: 'r1',
      type: 'rectangle',
      name: '',
      visible: true,
      opacity: 1,
      transform: [1, 0, 0, 1, 0, 0],
      fills: [],
      cornerRadius: 0,
    });
  });

  it('cada nodo recibe su propia matriz identidad', () => {
    const a = parseNodeProps('ellipse', { id: 'a', size: { width: 1, height: 1 } });
    const b = parseNodeProps('ellipse', { id: 'b', size: { width: 1, height: 1 } });
    expect(a.transform).not.toBe(b.transform);
  });

  it('las propiedades de un contenedor no incluyen sus hijos', () => {
    const frame = parseNodeProps('frame', { id: 'f', size: { width: 1, height: 1 } });
    expect('children' in frame).toBe(false);
    const group = parseNodeProps('group', { id: 'g' });
    expect('children' in group).toBe(false);
  });

  it('id, tipo e hijos no son propiedades editables', () => {
    expect(propertySchema('rectangle', 'id')).toBeUndefined();
    expect(propertySchema('rectangle', 'type')).toBeUndefined();
    expect(propertySchema('frame', 'children')).toBeUndefined();
    expect(propertySchema('rectangle', 'inventada')).toBeUndefined();
    expect(propertySchema('rectangle', 'opacity')).toBeDefined();
  });

  it('valida el valor de una propiedad con mensajes en español', () => {
    expect(parsePropertyValue('rectangle', 'opacity', 0.5)).toBe(0.5);
    expect(() => parsePropertyValue('rectangle', 'opacity', 3)).toThrow(z.ZodError);
    try {
      parsePropertyValue('rectangle', 'opacity', 3);
    } catch (error) {
      expect((error as z.ZodError).issues[0]?.message).toMatch(/grande|esperaba/i);
    }
    expect(() => parsePropertyValue('text', 'cornerRadius', 2)).toThrow(/no tienen la propiedad/);
  });
});
