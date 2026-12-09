import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import ejemplo from '../fixtures/ejemplo.ocanvas.json';
import minimo from '../fixtures/minimo.ocanvas.json';
import { type ParseResult, parseOblicua, parseOblicuaJson, serializeOblicuaJson } from './io';
import { cloneJson, isPlainObject, jsonEqual } from './json';
import type { OblicuaFile } from './schema/file';

function expectOk(result: ParseResult): OblicuaFile {
  if (!result.ok)
    throw new Error(`Se esperaba un archivo válido: ${JSON.stringify(result.issues)}`);
  return result.file;
}

/** Objeto en `path` dentro de un JSON, para modificarlo en un test. */
function at(root: unknown, ...path: (string | number)[]): Record<string, unknown> {
  let current: unknown = root;
  for (const key of path) current = (current as Record<string | number, unknown>)[key];
  if (!isPlainObject(current)) throw new Error(`No hay un objeto en ${path.join('.')}`);
  return current;
}

function expectIssues(result: ParseResult) {
  if (result.ok) throw new Error('Se esperaba que el archivo fuera inválido');
  return result.issues;
}

describe('lectura', () => {
  it('completa los valores por defecto del documento mínimo', () => {
    const file = expectOk(parseOblicua(minimo));
    const page = file.document.children[0];
    expect(file.document.name).toBe('');
    expect(file.document.colorSpace).toBe('srgb');
    expect(page?.name).toBe('');
    expect(page?.children).toEqual([]);
    expect(page?.background.a).toBe(1);
  });

  it('lee el ejemplo con todos los tipos de nodo', () => {
    const file = expectOk(parseOblicua(ejemplo));
    const [frame, vector, line] = file.document.children[0]?.children ?? [];
    expect(frame?.type).toBe('frame');
    expect(vector?.type).toBe('vector');
    expect(line?.type).toBe('line');
    if (frame?.type !== 'frame') return;
    const [rect, text, group] = frame.children;
    expect(rect?.type === 'rectangle' && rect.cornerRadius).toEqual([16, 16, 0, 0]);
    expect(text?.type === 'text' && text.style.fontFamily).toBe('Manrope');
    expect(group?.type === 'group' && group.children.map((child) => child.type)).toEqual([
      'ellipse',
      'star',
      'polygon',
    ]);
  });

  it('rechaza JSON mal formado', () => {
    const [issue] = expectIssues(parseOblicuaJson('{"formatVersion": '));
    expect(issue?.code).toBe('invalid-json');
  });

  it('rechaza archivos sin versión', () => {
    const [issue] = expectIssues(parseOblicua({ document: minimo.document }));
    expect(issue).toMatchObject({ code: 'invalid-version', path: ['formatVersion'] });
  });

  it('rechaza una versión mayor más nueva', () => {
    const [issue] = expectIssues(parseOblicua({ ...minimo, formatVersion: '2.0' }));
    expect(issue?.code).toBe('unsupported-version');
  });

  it('abre una versión menor más nueva con un aviso', () => {
    const result = parseOblicua({ ...minimo, formatVersion: '1.99' });
    expectOk(result);
    expect(result.ok && result.warnings.map((warning) => warning.code)).toEqual(['newer-version']);
  });

  it('informa errores de estructura con su ruta', () => {
    const bad = cloneJson(ejemplo);
    at(bad, 'document', 'children', 0, 'children', 0, 'fills', 0).color = { r: 2, g: 0, b: 0 };
    const issues = expectIssues(parseOblicua(bad));
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'invalid-structure',
        path: ['document', 'children', 0, 'children', 0, 'fills', 0, 'color', 'r'],
      }),
    );
  });

  it('exige que un grupo tenga hijos y que las páginas solo vayan en el documento', () => {
    const emptyGroup = {
      ...minimo,
      document: {
        ...minimo.document,
        children: [{ id: 'p', type: 'page', children: [{ id: 'g', type: 'group', children: [] }] }],
      },
    };
    expect(expectIssues(parseOblicua(emptyGroup))[0]?.code).toBe('invalid-structure');

    const pageInFrame = {
      ...minimo,
      document: {
        ...minimo.document,
        children: [
          {
            id: 'p',
            type: 'page',
            children: [
              {
                id: 'f',
                type: 'frame',
                size: { width: 1, height: 1 },
                children: [{ id: 'q', type: 'page' }],
              },
            ],
          },
        ],
      },
    };
    expect(expectIssues(parseOblicua(pageInFrame))[0]?.code).toBe('invalid-structure');
  });

  it('rechaza ids repetidos', () => {
    const bad = cloneJson(ejemplo);
    at(bad, 'document', 'children', 1).id = 'frame0000001';
    const [issue] = expectIssues(parseOblicua(bad));
    expect(issue).toMatchObject({ code: 'duplicate-id', path: ['document', 'children', 1, 'id'] });
    expect(issue?.message).toContain('document.children[0].children[0]');
  });

  it('rechaza redes vectoriales con índices fuera de rango', () => {
    const bad = cloneJson(ejemplo);
    at(bad, 'document', 'children', 0, 'children', 1, 'network', 'segments', 1).end = 9;
    const [issue] = expectIssues(parseOblicua(bad));
    expect(issue).toMatchObject({
      code: 'invalid-reference',
      path: ['document', 'children', 0, 'children', 1, 'network', 'segments', 1, 'end'],
    });
  });

  it('no deja que el JSON contamine prototipos', () => {
    const text =
      '{"formatVersion":"1.0","__proto__":{"contaminado":true},"document":{"id":"d","type":"document","children":[{"id":"p","type":"page","__proto__":{"contaminado":true}}]}}';
    const file = expectOk(parseOblicuaJson(text));
    expect(({} as Record<string, unknown>).contaminado).toBeUndefined();
    expect(Object.getPrototypeOf(file)).toBe(Object.prototype);
    expect((file as unknown as Record<string, unknown>).contaminado).toBeUndefined();
  });
});

describe('escritura', () => {
  it('escribe JSON legible con salto de línea final y la versión actual', () => {
    const text = serializeOblicuaJson(expectOk(parseOblicua(minimo)));
    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "formatVersion": "1.10"');
  });

  it('ida y vuelta: leer lo escrito devuelve el mismo documento', () => {
    const file = expectOk(parseOblicua(ejemplo));
    const again = expectOk(parseOblicuaJson(serializeOblicuaJson(file)));
    expect(jsonEqual(again, file)).toBe(true);
    expect(serializeOblicuaJson(again)).toBe(serializeOblicuaJson(file));
  });

  it('conserva los campos que no conoce, en cualquier nivel', () => {
    const future = cloneJson(ejemplo);
    at(future).formatVersion = '1.99';
    at(future).thumbnailHint = 'top-left';
    at(future, 'document', 'children', 0).guides = [{ axis: 'x', offset: 10 }];
    at(future, 'document', 'children', 0, 'children', 0, 'fills', 0).imageHash = 'abc';

    const text = serializeOblicuaJson(expectOk(parseOblicua(future)));
    const written = JSON.parse(text);
    expect(written.formatVersion).toBe('1.99');
    expect(written.thumbnailHint).toBe('top-left');
    expect(written.document.children[0].guides).toEqual([{ axis: 'x', offset: 10 }]);
    expect(written.document.children[0].children[0].fills[0].imageHash).toBe('abc');
  });
});

describe('ida y vuelta con documentos aleatorios', () => {
  const color = fc.record({
    r: fc.double({ min: 0, max: 1, noNaN: true }),
    g: fc.double({ min: 0, max: 1, noNaN: true }),
    b: fc.double({ min: 0, max: 1, noNaN: true }),
    a: fc.double({ min: 0, max: 1, noNaN: true }),
  });
  const finite = fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true });
  const name = fc.string({ maxLength: 12, unit: 'grapheme' });
  const shape = fc.record({
    type: fc.constantFrom('rectangle', 'ellipse', 'polygon', 'star', 'line', 'text'),
    name,
    transform: fc.tuple(finite, finite, finite, finite, finite, finite),
    size: fc.record({
      width: fc.double({ min: 0, max: 1e5, noNaN: true }),
      height: fc.double({ min: 0, max: 1e5, noNaN: true }),
    }),
    fills: fc.array(fc.record({ type: fc.constant('solid'), color }), { maxLength: 3 }),
    opacity: fc.double({ min: 0, max: 1, noNaN: true }),
    visible: fc.boolean(),
  });
  const tree = fc.letrec((tie) => ({
    node: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      shape,
      fc.record({
        type: fc.constant('frame'),
        name,
        size: fc.record({ width: fc.nat(2000), height: fc.nat(2000) }),
        children: fc.array(tie('node'), { maxLength: 4 }),
      }),
      fc.record({
        type: fc.constant('group'),
        name,
        children: fc.array(tie('node'), { minLength: 1, maxLength: 3 }),
      }),
    ),
  }));

  /** Asigna ids únicos y arma un archivo válido con los nodos generados. */
  function toFile(pages: unknown[][]): Record<string, unknown> {
    let counter = 0;
    const withIds = (node: unknown): unknown => {
      const copy: Record<string, unknown> = { ...(node as object), id: `n${counter++}` };
      if (Array.isArray(copy.children)) copy.children = copy.children.map(withIds);
      return copy;
    };
    return {
      formatVersion: '1.0',
      document: {
        id: 'doc',
        type: 'document',
        children: pages.map((children, i) => ({
          id: `page${i}`,
          type: 'page',
          children: children.map(withIds),
        })),
      },
    };
  }

  it('leer, escribir y volver a leer no cambia nada', () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(tree.node, { maxLength: 5 }), { minLength: 1, maxLength: 3 }),
        (pages) => {
          const file = expectOk(parseOblicua(toFile(pages)));
          const again = expectOk(parseOblicuaJson(serializeOblicuaJson(file)));
          return jsonEqual(again, file);
        },
      ),
      { numRuns: 200 },
    );
  });
});
