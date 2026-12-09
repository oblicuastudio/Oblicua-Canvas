import { jsonEqual, type NodeProps, parseNodeProps } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { applyToPoint, rotation } from '../geometry/matrix';
import { exampleFile } from '../testing/fixtures';
import { checkInvariants } from '../testing/invariants';
import { ModelError } from './errors';
import type { Patch } from './patch';
import { DocumentStore } from './store';

const rect = (id: string, x = 0, y = 0): NodeProps =>
  parseNodeProps('rectangle', {
    id,
    size: { width: 10, height: 20 },
    transform: [1, 0, 0, 1, x, y],
  }) as NodeProps;

function applyAll(doc: DocumentStore, patches: readonly Patch[]): Patch[] {
  const inverse: Patch[][] = [];
  for (const patch of patches) {
    const result = doc.apply(patch);
    if (result) inverse.push([...result.inverse]);
  }
  return inverse.reverse().flat();
}

function expectModelError(fn: () => unknown, code: ModelError['code']) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ModelError);
    expect((error as ModelError).code).toBe(code);
    return;
  }
  throw new Error(`Se esperaba un ModelError "${code}"`);
}

describe('DocumentStore: archivo', () => {
  it('ida y vuelta: abrir y volver a guardar no cambia el documento', () => {
    const file = exampleFile();
    const doc = DocumentStore.fromFile(file);
    expect(jsonEqual(doc.toFile(), file)).toBe(true);
    expect(doc.size).toBe(12);
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('el archivo devuelto es una copia independiente', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const file = doc.toFile();
    file.document.name = 'cambiado';
    expect(doc.require(doc.rootId).name).toBe('Ejemplo de formas');
  });

  it('expone el árbol', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    expect(doc.pages()).toEqual(['page00000001', 'page00000002']);
    expect(doc.childrenOf('frame0000001')).toEqual([
      'rect00000001',
      'text00000001',
      'group0000001',
    ]);
    expect(doc.parentOf('star00000001')).toBe('group0000001');
    expect(doc.pageOf('star00000001')).toBe('page00000001');
    expect(doc.pageOf('page00000002')).toBe('page00000002');
    expect(doc.ancestors('star00000001')).toEqual([
      'group0000001',
      'frame0000001',
      'page00000001',
      'doc000000001',
    ]);
    expect(doc.descendants('frame0000001')).toEqual([
      'rect00000001',
      'text00000001',
      'group0000001',
      'ellipse00001',
      'star00000001',
      'poly00000001',
    ]);
  });
});

describe('DocumentStore: geometría', () => {
  it('compone transformaciones anidadas', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    // marco (100, 80) + grupo (24, 120) + estrella (64, 0)
    expect(applyToPoint(doc.worldTransform('star00000001'), { x: 0, y: 0 })).toEqual({
      x: 188,
      y: 200,
    });
  });

  it('la caja de un grupo es la unión de sus hijos', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    expect(doc.worldBounds('group0000001')).toEqual({ x: 124, y: 200, width: 176, height: 48 });
    expect(doc.localBounds('group0000001')).toEqual({ x: 0, y: 0, width: 176, height: 48 });
    expect(doc.worldBounds('page00000001')).toBeUndefined();
  });

  it('la caja de un nodo rotado envuelve sus esquinas', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const line = doc.worldBounds('line00000001');
    expect(line?.x).toBeCloseTo(400);
    expect(line?.width).toBeCloseTo(120 * Math.SQRT1_2);
    expect(line?.height).toBeCloseTo(120 * Math.SQRT1_2);
  });

  it('mover un marco actualiza la geometría en caché de sus descendientes', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    doc.worldBounds('star00000001');
    doc.worldBounds('group0000001');
    doc.apply({ op: 'set', id: 'frame0000001', key: 'transform', value: [1, 0, 0, 1, 0, 0] });
    expect(applyToPoint(doc.worldTransform('star00000001'), { x: 0, y: 0 })).toEqual({
      x: 88,
      y: 120,
    });
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('cambiar el tamaño de un hijo actualiza la caja del grupo', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    expect(doc.worldBounds('group0000001')?.width).toBe(176);
    doc.apply({ op: 'set', id: 'poly00000001', key: 'size', value: { width: 100, height: 48 } });
    expect(doc.worldBounds('group0000001')?.width).toBe(228);
  });
});

describe('DocumentStore: parches', () => {
  it('cada parche devuelve su inverso, y aplicarlos restaura el documento', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const before = doc.toFile();
    const inverse = applyAll(doc, [
      { op: 'create', node: rect('nuevo1'), parent: 'page00000001', index: 0 },
      { op: 'set', id: 'nuevo1', key: 'opacity', value: 0.5 },
      { op: 'move', id: 'nuevo1', parent: 'frame0000001', index: 1 },
      { op: 'set', id: 'frame0000001', key: 'transform', value: rotation(0.3) },
      { op: 'delete', id: 'group0000001' },
      { op: 'move', id: 'text00000001', parent: 'page00000002', index: 0 },
    ]);
    expect(checkInvariants(doc)).toEqual([]);
    applyAll(doc, inverse);
    expect(jsonEqual(doc.toFile(), before)).toBe(true);
    expect(checkInvariants(doc)).toEqual([]);
  });

  it('eliminar recrea el subárbol completo al deshacer, en su lugar', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const result = doc.apply({ op: 'delete', id: 'frame0000001' });
    expect(doc.has('star00000001')).toBe(false);
    expect(result?.inverse.map((patch) => patch.op)).toEqual(Array(7).fill('create'));
    applyAll(doc, result?.inverse ?? []);
    expect(doc.childrenOf('page00000001')[0]).toBe('frame0000001');
    expect(doc.childrenOf('group0000001')).toEqual([
      'ellipse00001',
      'star00000001',
      'poly00000001',
    ]);
  });

  it('un cambio que no cambia nada no se registra', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const version = doc.version;
    expect(
      doc.apply({ op: 'set', id: 'rect00000001', key: 'name', value: 'Encabezado' }),
    ).toBeUndefined();
    expect(
      doc.apply({ op: 'move', id: 'rect00000001', parent: 'frame0000001', index: 0 }),
    ).toBeUndefined();
    expect(doc.version).toBe(version);
  });

  it('valida y completa los valores al aplicarlos', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const result = doc.apply({
      op: 'set',
      id: 'rect00000001',
      key: 'fills',
      value: [{ type: 'solid', color: { r: 1, g: 0, b: 0 } }],
    });
    expect(result?.applied).toMatchObject({
      value: [{ type: 'solid', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }],
    });
  });

  it('versiona los nodos que cambian', () => {
    const doc = DocumentStore.fromFile(exampleFile());
    const node = doc.nodeVersion('rect00000001');
    const parent = doc.nodeVersion('frame0000001');
    doc.apply({ op: 'set', id: 'rect00000001', key: 'opacity', value: 0.2 });
    expect(doc.nodeVersion('rect00000001')).toBe(node + 1);
    doc.apply({ op: 'move', id: 'rect00000001', parent: 'frame0000001', index: 2 });
    expect(doc.nodeVersion('frame0000001')).toBe(parent + 1);
  });

  it('conserva los campos desconocidos al eliminar y recrear', () => {
    const file = exampleFile();
    const page = file.document.children[0];
    Object.assign(page?.children[2] ?? {}, { futuro: { dato: 1 } });
    const doc = DocumentStore.fromFile(file);
    const result = doc.apply({ op: 'delete', id: 'line00000001' });
    applyAll(doc, result?.inverse ?? []);
    expect((doc.require('line00000001') as unknown as Record<string, unknown>).futuro).toEqual({
      dato: 1,
    });
  });
});

describe('DocumentStore: reglas', () => {
  const doc = () => DocumentStore.fromFile(exampleFile());

  it('rechaza ciclos', () => {
    expectModelError(
      () => doc().apply({ op: 'move', id: 'frame0000001', parent: 'group0000001', index: 0 }),
      'cycle',
    );
  });

  it('rechaza contenedores inválidos', () => {
    expectModelError(
      () => doc().apply({ op: 'create', node: rect('x'), parent: 'rect00000001', index: 0 }),
      'invalid-parent',
    );
    expectModelError(
      () => doc().apply({ op: 'move', id: 'page00000002', parent: 'frame0000001', index: 0 }),
      'invalid-parent',
    );
  });

  it('rechaza ids repetidos, índices fuera de rango y valores inválidos', () => {
    expectModelError(
      () =>
        doc().apply({ op: 'create', node: rect('rect00000001'), parent: 'page00000001', index: 0 }),
      'duplicate-id',
    );
    expectModelError(
      () => doc().apply({ op: 'create', node: rect('x'), parent: 'page00000001', index: 9 }),
      'invalid-index',
    );
    expectModelError(
      () => doc().apply({ op: 'set', id: 'rect00000001', key: 'opacity', value: 7 }),
      'invalid-property',
    );
    expectModelError(
      () => doc().apply({ op: 'set', id: 'rect00000001', key: 'id', value: 'otro' }),
      'invalid-property',
    );
  });

  it('no permite eliminar ni mover el documento', () => {
    expectModelError(() => doc().apply({ op: 'delete', id: 'doc000000001' }), 'root');
  });

  it('un parche inválido no deja cambios a medias', () => {
    const store = doc();
    const before = store.toFile();
    expect(() =>
      store.apply({ op: 'move', id: 'frame0000001', parent: 'star00000001', index: 0 }),
    ).toThrow();
    expect(jsonEqual(store.toFile(), before)).toBe(true);
  });
});
