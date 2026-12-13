/**
 * Motor de texto: medición (y su caché), reemplazo de fuentes, caracteres sin fuente y la
 * caja de lo que dibuja un texto.
 */
import { createNode, Session, sequentialIds, updateNodes } from '@oblicua-canvas/core';
import { TextStyle } from '@oblicua-canvas/format';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyCase,
  type CanvasKit,
  disposeLayout,
  FontLibrary,
  loadCanvasKit,
  paragraphAt,
  Scene,
  sceneTextOf,
  TextEngine,
  wordAt,
  wordBoundary,
} from '../src/index';
import { MANROPE, NOTO_ARABIC, testFontLibrary } from './fonts';

let ck: CanvasKit;

beforeAll(async () => {
  ck = await loadCanvasKit();
});

const style = (input: Partial<TextStyle> = {}) => TextStyle.parse({ fontSize: 16, ...input });
const node = (
  characters: string,
  autoResize: 'none' | 'height' | 'width-and-height' = 'width-and-height',
  width = 100,
  input: Partial<TextStyle> = {},
) => ({ characters, style: style(input), autoResize, size: { width, height: 10 } });

describe('medición de texto', () => {
  it('ancho automático: el ancho y el alto que ocupa; alto automático: solo el alto', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const line = engine.measure(node('Texto'));
    expect(line.width).toBeGreaterThan(30);
    expect(line.height).toBe(22);
    // Dos líneas con un salto: el doble de alto.
    expect(engine.measure(node('Texto\nmás')).height).toBe(44);
    // Un salto al final suma una línea vacía, como en Figma.
    expect(engine.measure(node('a\n')).height).toBe(44);
    // Un texto vacío ocupa una línea de alto y nada de ancho.
    expect(engine.measure(node(''))).toEqual({ width: 0, height: 22 });

    const wrapped = engine.measure(node('Un texto que no entra', 'height', 60));
    expect(wrapped.width).toBe(60);
    expect(wrapped.height).toBeGreaterThan(22);
    // Tamaño fijo: el que tiene.
    expect(engine.measure(node('Texto', 'none', 77))).toEqual({ width: 77, height: 10 });
    engine.dispose();
  });

  it('el peso, el tamaño, el espaciado y el interlineado cambian la medida', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const base = engine.measure(node('Oblicua'));
    expect(
      engine.measure(node('Oblicua', undefined, 0, { fontWeight: 800 })).width,
    ).toBeGreaterThan(base.width);
    expect(engine.measure(node('Oblicua', undefined, 0, { fontSize: 32 })).width).toBeCloseTo(
      base.width * 2,
      0,
    );
    expect(
      engine.measure(node('Oblicua', undefined, 0, { letterSpacing: { unit: 'px', value: 2 } }))
        .width,
    ).toBeCloseTo(base.width + 2 * 'Oblicua'.length, 0);
    expect(
      engine.measure(node('Oblicua', undefined, 0, { lineHeight: { unit: 'px', value: 40 } }))
        .height,
    ).toBe(40);
    expect(
      engine.measure(node('Oblicua', undefined, 0, { lineHeight: { unit: 'percent', value: 200 } }))
        .height,
    ).toBe(32);
    engine.dispose();
  });

  it('guarda las mediciones y las descarta cuando cambian las fuentes', () => {
    const library = new FontLibrary();
    library.add(MANROPE);
    const engine = new TextEngine(ck, library);
    const first = engine.measure(node('Hola'));
    expect(engine.cachedMeasures).toBe(1);
    expect(engine.measure(node('Hola'))).toEqual(first);
    expect(engine.cachedMeasures).toBe(1);
    engine.measure(node('Chau'));
    expect(engine.cachedMeasures).toBe(2);

    let changed = 0;
    engine.onFontsChange(() => changed++);
    library.add(NOTO_ARABIC);
    expect(changed).toBe(1);
    expect(engine.cachedMeasures).toBe(0);
    engine.dispose();
  });

  it('una familia que no está se dibuja con la de reemplazo', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    expect(engine.measure(node('Texto', undefined, 0, { fontFamily: 'No Existe' }))).toEqual(
      engine.measure(node('Texto')),
    );
    engine.dispose();
  });

  it('avisa los caracteres que ninguna fuente puede dibujar', () => {
    const library = new FontLibrary();
    library.add(MANROPE);
    const engine = new TextEngine(ck, library);
    const missing: number[] = [];
    engine.onMissingCharacters((codepoints) => missing.push(...codepoints));
    const layout = engine.layout(sceneTextOf(node('Hola مرحبا')));
    const [block] = layout.blocks;
    if (!block) throw new Error('Sin bloque');
    engine.reportMissing(block.paragraph);
    engine.reportMissing(block.paragraph);
    disposeLayout(layout);
    expect(missing).toContain('م'.codePointAt(0));
    // Cada carácter se avisa una sola vez.
    expect(new Set(missing).size).toBe(missing.length);
    engine.dispose();
  });

  it('las etiquetas del overlay miden su ancho y se cortan con "…"', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const label = { fontSize: 11, color: { r: 0, g: 0, b: 0, a: 1 } };
    const width = engine.labelWidth('Marco 1', label);
    expect(width).toBeGreaterThan(20);
    expect(engine.label('Un nombre de marco muy largo', label, 40).getLongestLine()).toBeLessThan(
      41,
    );
    engine.dispose();
  });
});

describe('caja de un texto en la escena', () => {
  it('un texto de tamaño fijo que desborda agranda su caja visual', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const session = Session.create({ idGenerator: sequentialIds('t') });
    const id = session.execute(createNode, {
      type: 'text',
      props: {
        characters: 'Uno\nDos\nTres\nCuatro',
        size: { width: 80, height: 20 },
        autoResize: 'none',
        fills: [{ type: 'solid', color: { r: 0, g: 0, b: 0 } }],
      },
    });
    const plain = Scene.fromDocument(session.doc).get(id);
    const measured = Scene.fromDocument(session.doc, { text: engine }).get(id);
    expect(plain?.bounds?.height).toBe(20);
    expect(measured?.bounds?.height).toBeGreaterThanOrEqual(88);

    // Al cambiar el texto, la escena se actualiza con lo que ocupa.
    const scene = Scene.fromDocument(session.doc, { text: engine });
    session.onChange((event) => scene.apply(session.doc, event.patches));
    session.execute(updateNodes, { ids: [id], props: { characters: 'Uno' } });
    expect(scene.get(id)?.bounds?.height).toBe(22);
    engine.dispose();
  });
});

describe('mayúsculas y minúsculas', () => {
  it('transforma sin cambiar el largo del texto', () => {
    expect(applyCase('hola mundo', 'upper')).toBe('HOLA MUNDO');
    expect(applyCase('HOLA Mundo', 'lower')).toBe('hola mundo');
    expect(applyCase('hola mundo-nuevo ¿qué tal?', 'title')).toBe('Hola Mundo-Nuevo ¿Qué Tal?');
    expect(applyCase('straße', 'upper')).toHaveLength('straße'.length);
    expect(applyCase('ñandú', 'original')).toBe('ñandú');
  });
});

describe('biblioteca de fuentes', () => {
  it('elige la cara más cercana al peso y al estilo pedidos', () => {
    const library = new FontLibrary();
    const face = (weight: number, italic = false) => ({
      family: 'Prueba',
      italic,
      weight: [weight, weight] as const,
      variable: false,
      files: [{ key: `${weight}${italic}`, bytes: new Uint8Array() }],
    });
    library.add(face(300));
    library.add(face(700));
    library.add(face(400, true));
    expect(library.resolve('prueba', 300, false)?.face.weight[0]).toBe(300);
    expect(library.resolve('Prueba', 600, false)?.face.weight[0]).toBe(700);
    expect(library.resolve('Prueba', 350, false)?.face.weight[0]).toBe(300);
    expect(library.resolve('Prueba', 700, true)?.face.italic).toBe(true);
    expect(library.resolve('Otra', 400, false)).toBeUndefined();

    library.add(MANROPE);
    expect(library.resolve('Otra', 400, false)).toMatchObject({ fallback: true });
    // Una variable cubre todo su rango.
    expect(library.resolve('Manrope', 650, false)?.face.variable).toBe(true);
  });

  it('suma archivos a una cara que ya existe y avisa solo si hay algo nuevo', () => {
    const library = new FontLibrary();
    let changes = 0;
    library.onChange(() => changes++);
    const [latin, latinExt] = MANROPE.files;
    expect(library.add({ ...MANROPE, files: [latin as never] })).toBe(true);
    expect(library.add({ ...MANROPE, files: [latin as never, latinExt as never] })).toBe(true);
    expect(library.add(MANROPE)).toBe(false);
    expect(library.facesOf('Manrope')[0]?.files).toHaveLength(2);
    expect(changes).toBe(2);
  });
});

describe('geometría para editar', () => {
  const textOf = (
    characters: string,
    autoResize: 'none' | 'height' | 'width-and-height' = 'height',
    width = 120,
  ) => sceneTextOf({ characters, style: style(), autoResize, size: { width, height: 200 } });

  it('el cursor avanza con el texto y salta de línea en los cortes', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const characters = 'Hola mundo\nchau';
    const geometry = engine.geometry(textOf(characters), characters);
    expect(geometry.lines).toHaveLength(2);
    const start = geometry.caret(0);
    const after = geometry.caret(4);
    expect(start.x).toBeCloseTo(0, 0);
    expect(after.x).toBeGreaterThan(start.x);
    expect(after.top).toBe(start.top);
    // Antes del salto, en la primera línea; después, en la segunda.
    expect(geometry.caret(10).top).toBe(start.top);
    expect(geometry.caret(11).top).toBeGreaterThan(start.top);
    expect(geometry.caret(11).x).toBeCloseTo(0, 0);
    // Un punto vuelve al índice más cercano.
    expect(geometry.indexAt({ x: after.x + 0.5, y: start.top + 5 })).toBe(4);
    expect(geometry.indexAt({ x: 1000, y: 1000 })).toBe(characters.length);
    // Arriba y abajo conservan la posición horizontal.
    expect(geometry.verticalMove(13, -1, geometry.caret(13).x)).toBeLessThanOrEqual(4);
    expect(geometry.verticalMove(2, 1, geometry.caret(2).x)).toBeGreaterThan(10);
    expect(geometry.verticalMove(2, -1, 0)).toBe(0);
    geometry.dispose();
    engine.dispose();
  });

  it('la selección cubre una línea por renglón; un texto vacío tiene cursor', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const characters = 'Una línea que se corta en varias';
    const geometry = engine.geometry(textOf(characters, 'height', 80), characters);
    expect(geometry.lines.length).toBeGreaterThan(1);
    const rects = geometry.selectionRects(0, characters.length);
    expect(new Set(rects.map((rect) => rect.y)).size).toBe(geometry.lines.length);
    expect(geometry.selectionRects(3, 3)).toEqual([]);
    geometry.dispose();

    const empty = engine.geometry(textOf(''), '');
    expect(empty.caret(0).bottom - empty.caret(0).top).toBeGreaterThan(10);
    empty.dispose();

    const trailing = engine.geometry(textOf('a\n'), 'a\n');
    expect(trailing.caret(2).top).toBeGreaterThan(trailing.caret(0).top);
    trailing.dispose();
    engine.dispose();
  });

  it('listas: sangría francesa, viñeta al costado y cursor en todo el texto (ADR 0069)', () => {
    const engine = new TextEngine(ck, testFontLibrary());
    const characters = 'Compras\nleche entera y pan del día\nhuevos';
    const runs = [{ start: 8, end: characters.length, style: { list: 'bullet' as const } }];
    const text = sceneTextOf({
      characters,
      style: style(),
      styleRuns: runs,
      autoResize: 'height',
      size: { width: 120, height: 200 },
    });
    expect(text.paragraphs?.map((paragraph) => paragraph.marker ?? '')).toEqual(['', '•', '•']);
    const geometry = engine.geometry(text, characters);
    const first = geometry.lines[0];
    const item = geometry.lines.filter((line) => line.start >= 8 && line.start < 34);
    // El ítem se corta en varias líneas, todas corridas por la sangría.
    expect(item.length).toBeGreaterThan(1);
    for (const line of item) expect(line.left).toBeGreaterThan((first?.left ?? 0) + 10);
    // La viñeta va a la izquierda del ítem, en su línea de base.
    expect(geometry.markers).toHaveLength(2);
    expect(geometry.markers[0]?.left).toBeLessThan(item[0]?.left ?? 0);
    expect(geometry.markers[0]?.baseline).toBeCloseTo(item[0]?.baseline ?? 0, 3);
    // El cursor recorre los bloques: antes del salto, al final del título; después, en el ítem.
    expect(geometry.caret(7).top).toBe(geometry.caret(0).top);
    expect(geometry.caret(8).x).toBeCloseTo(item[0]?.left ?? 0, 0);
    expect(geometry.indexAt({ x: 1000, y: 1000 })).toBe(characters.length);
    expect(geometry.selectionRects(0, characters.length).length).toBeGreaterThan(3);
    geometry.dispose();
    // Medir cuenta la sangría.
    const plain = engine.measure({
      characters,
      style: style(),
      autoResize: 'width-and-height',
      size: { width: 1, height: 1 },
    });
    const listed = engine.measure({
      characters,
      style: style(),
      styleRuns: runs,
      autoResize: 'width-and-height',
      size: { width: 1, height: 1 },
    });
    expect(listed.width).toBeGreaterThan(plain.width);
    engine.dispose();
  });

  it('las listas numeradas cuentan por nivel', () => {
    const characters = 'a\nb\nc\nd';
    const text = sceneTextOf({
      characters,
      style: style(),
      styleRuns: [
        { start: 0, end: 4, style: { list: 'ordered' as const } },
        { start: 4, end: 6, style: { list: 'ordered' as const, indent: 1 } },
        { start: 6, end: 7, style: { list: 'ordered' as const } },
      ],
      autoResize: 'height',
      size: { width: 120, height: 200 },
    });
    expect(text.paragraphs?.map((paragraph) => paragraph.marker)).toEqual(['1.', '2.', 'a.', '3.']);
  });

  it('palabras y párrafos para el doble y el triple clic', () => {
    expect(wordAt('Hola mundo', 6)).toEqual({ start: 5, end: 10 });
    expect(paragraphAt('uno\ndos\ntres', 5)).toEqual({ start: 4, end: 7 });
    expect(paragraphAt('\nuno', 0)).toEqual({ start: 0, end: 0 });
    expect(wordBoundary('Hola mundo feliz', 7, 1)).toBe(10);
    expect(wordBoundary('Hola mundo feliz', 7, -1)).toBe(5);
  });

  it('los tramos se dibujan cada uno con su estilo y su relleno', () => {
    const text = sceneTextOf({
      characters: 'Hola mundo',
      style: style(),
      autoResize: 'width-and-height',
      size: { width: 100, height: 20 },
      fills: [
        {
          type: 'solid',
          color: { r: 0, g: 0, b: 0, a: 1 },
          opacity: 1,
          visible: true,
          blendMode: 'normal',
        },
      ],
      styleRuns: [
        { start: 0, end: 4, style: { fontWeight: 800 } },
        { start: 5, end: 10, style: { fills: [] } },
      ],
    });
    expect(text.spans.map((span) => span.text)).toEqual(['Hola', ' ', 'mundo']);
    expect(text.spans[0]?.style.fontWeight).toBe(800);
    expect(text.spans[2]?.fills).toEqual([]);
    expect(applyCase('lo', 'title', 'a')).toBe('lo');
  });
});
