import { jsonEqual, type TextRun, TextStyle, type TextStyleOverride } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createNode } from '../commands/nodes';
import { replaceText, setTextRangeStyle, setTextStyle } from '../commands/text';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import {
  applyRangeStyle,
  normalizeRuns,
  overrideAt,
  type StyledText,
  spliceText,
  stylesInRange,
} from './runs';

const base = (characters: string, styleRuns: TextRun[] = []): StyledText => ({
  characters,
  style: TextStyle.parse({}),
  styleRuns,
  fills: [],
});
const bold: TextStyleOverride = { fontWeight: 700 };
const big: TextStyleOverride = { fontSize: 32 };

/** Estilo de cada carácter, para comparar con un modelo simple. */
function perCharacter(text: StyledText): TextStyleOverride[] {
  return [...Array(text.characters.length).keys()].map((i) => overrideAt(text.styleRuns, i));
}

describe('tramos de estilo', () => {
  it('se normalizan: dentro del texto, ordenados, sin vacíos y unidos', () => {
    expect(
      normalizeRuns(
        [
          { start: 4, end: 6, style: bold },
          { start: 0, end: 2, style: bold },
          { start: 2, end: 4, style: bold },
          { start: 8, end: 20, style: big },
          { start: 6, end: 7, style: {} },
        ],
        10,
      ),
    ).toEqual([
      { start: 0, end: 6, style: bold },
      { start: 8, end: 10, style: big },
    ]);
    // Un campo igual al del texto no es un cambio.
    expect(normalizeRuns([{ start: 0, end: 2, style: { fontWeight: 400 } }], 5, base(''))).toEqual(
      [],
    );
  });

  it('lo escrito toma el estilo del carácter anterior, o el pedido', () => {
    const text = base('Hola mundo', [{ start: 0, end: 4, style: bold }]);
    expect(spliceText(text, 4, 4, '!')).toEqual({
      characters: 'Hola! mundo',
      styleRuns: [{ start: 0, end: 5, style: bold }],
    });
    expect(spliceText(text, 4, 4, '!', {}).styleRuns).toEqual([{ start: 0, end: 4, style: bold }]);
    expect(spliceText(text, 10, 10, '?', big).styleRuns).toEqual([
      { start: 0, end: 4, style: bold },
      { start: 10, end: 11, style: big },
    ]);
    // Al principio, el del primer carácter.
    expect(spliceText(text, 0, 0, '¡').styleRuns).toEqual([{ start: 0, end: 5, style: bold }]);
    // Borrar corre los tramos que siguen y achica los que corta.
    expect(
      spliceText(base('abcdef', [{ start: 3, end: 6, style: big }]), 1, 4, '').styleRuns,
    ).toEqual([{ start: 1, end: 3, style: big }]);
  });

  it('dar estilo a un rango corta los tramos en sus bordes', () => {
    const text = base('abcdefgh', [{ start: 2, end: 6, style: bold }]);
    expect(applyRangeStyle(text, 4, 8, big)).toEqual([
      { start: 2, end: 4, style: bold },
      { start: 4, end: 6, style: { ...bold, ...big } },
      { start: 6, end: 8, style: big },
    ]);
    expect(
      stylesInRange({ ...text, styleRuns: applyRangeStyle(text, 4, 8, big) }, 3, 7),
    ).toHaveLength(3);
    expect(stylesInRange(text, 0, 2)).toHaveLength(1);
    expect(stylesInRange(text, 3, 3)[0]?.fontWeight).toBe(700);
  });

  it('coinciden con un modelo carácter por carácter', () => {
    const styles: TextStyleOverride[] = [
      {},
      bold,
      big,
      { ...bold, ...big },
      { fontStyle: 'italic' },
    ];
    const op = fc.oneof(
      fc.record({
        kind: fc.constant('splice' as const),
        a: fc.nat(12),
        b: fc.nat(12),
        text: fc.string({ maxLength: 4 }),
        style: fc.option(fc.constantFrom(...styles), { nil: undefined }),
      }),
      fc.record({
        kind: fc.constant('style' as const),
        a: fc.nat(12),
        b: fc.nat(12),
        style: fc.constantFrom(...styles.slice(1)),
      }),
    );
    fc.assert(
      fc.property(fc.array(op, { maxLength: 15 }), (ops) => {
        let text = base('abcdefghij');
        let model = perCharacter(text);
        for (const step of ops) {
          const length = text.characters.length;
          const start = Math.min(step.a, step.b, length);
          const end = Math.min(Math.max(step.a, step.b), length);
          if (step.kind === 'splice') {
            const inherited =
              step.style ?? model[start > 0 ? start - 1 : end < length ? end : 0] ?? {};
            const next = spliceText(text, start, end, step.text, step.style);
            model = [
              ...model.slice(0, start),
              ...Array(step.text.length).fill(inherited),
              ...model.slice(end),
            ];
            text = { ...text, ...next };
          } else {
            text = { ...text, styleRuns: applyRangeStyle(text, start, end, step.style) };
            model = model.map((style, i) =>
              i >= start && i < end ? { ...style, ...step.style } : style,
            );
          }
          const actual = perCharacter(text);
          expect(actual.length).toBe(model.length);
          actual.forEach((style, i) => {
            expect(jsonEqual(style, normalizeStyle(model[i] ?? {}))).toBe(true);
          });
          // Siempre canónicos.
          expect(normalizeRuns(text.styleRuns, text.characters.length, text)).toEqual(
            text.styleRuns,
          );
        }
      }),
      { numRuns: 300 },
    );
  });
});

/** Un campo igual al del estilo base no cuenta. */
function normalizeStyle(style: TextStyleOverride): TextStyleOverride {
  const result = { ...style };
  if (result.fontWeight === 400) delete result.fontWeight;
  if (result.fontSize === 16) delete result.fontSize;
  if (result.fontStyle === 'normal') delete result.fontStyle;
  return result;
}

describe('comandos de edición de texto', () => {
  function setup() {
    const session = Session.create({ idGenerator: sequentialIds('e') });
    const id = session.execute(createNode, {
      type: 'text',
      props: { characters: 'Hola mundo', size: { width: 10, height: 10 } },
    });
    const node = () => session.doc.require(id) as StyledText & { type: 'text' };
    return { session, id, node };
  }

  it('escribir seguido con la misma clave es un solo paso del historial', () => {
    const { session, id, node } = setup();
    let caret = 4;
    for (const char of '!!!') {
      session.execute(replaceText, {
        id,
        start: caret,
        end: caret,
        text: char,
        mergeKey: 'escribir',
      });
      caret++;
    }
    expect(node().characters).toBe('Hola!!! mundo');
    session.undo();
    expect(node().characters).toBe('Hola mundo');
  });

  it('estilo por rango; para todo el texto va al estilo del texto', () => {
    const { session, id, node } = setup();
    session.execute(setTextRangeStyle, { id, start: 0, end: 4, patch: bold });
    expect(node().styleRuns).toEqual([{ start: 0, end: 4, style: bold }]);
    session.execute(setTextRangeStyle, { id, start: 0, end: 10, patch: big });
    expect(node().style.fontSize).toBe(32);
    expect(node().styleRuns).toEqual([{ start: 0, end: 4, style: bold }]);
    // Cambiar el peso de todo el texto lo quita de los tramos.
    session.execute(setTextStyle, { ids: [id], patch: { fontWeight: 300 } });
    expect(node().styleRuns).toEqual([]);
    expect(node().style.fontWeight).toBe(300);
    // Rellenos por tramo.
    const red = [
      {
        type: 'solid' as const,
        color: { r: 1, g: 0, b: 0, a: 1 },
        opacity: 1,
        visible: true,
        blendMode: 'normal' as const,
      },
    ];
    session.execute(setTextRangeStyle, { id, start: 5, end: 10, patch: { fills: red } });
    expect(node().styleRuns).toEqual([{ start: 5, end: 10, style: { fills: red } }]);
  });

  it('un rango fuera del texto se recorta; un id que no es texto falla sin cambiar nada', () => {
    const { session, id, node } = setup();
    session.execute(replaceText, { id, start: 8, end: 99, text: 'ñ' });
    expect(node().characters).toBe('Hola munñ');
    expect(() =>
      session.execute(replaceText, { id: session.currentPage, start: 0, end: 0, text: 'x' }),
    ).toThrow();
  });
});

describe('vínculos (formato 1.11)', () => {
  it('se dan a una parte del texto y un vínculo vacío los quita', () => {
    const session = Session.create({ idGenerator: sequentialIds('l') });
    const id = session.execute(createNode, {
      type: 'text',
      props: { characters: 'Ver más info', size: { width: 1, height: 1 } },
    });
    session.execute(setTextRangeStyle, {
      id,
      start: 4,
      end: 7,
      patch: { link: 'https://oblicua.app', textDecoration: 'underline' },
    });
    const text = () => session.doc.require(id) as StyledText & { type: 'text' };
    expect(stylesInRange(text(), 4, 7)[0]).toMatchObject({ link: 'https://oblicua.app' });
    expect(stylesInRange(text(), 0, 3)[0]?.link).toBeUndefined();

    session.execute(setTextRangeStyle, { id, start: 4, end: 7, patch: { link: '' } });
    expect(text().styleRuns.every((run) => run.style.link === undefined)).toBe(true);

    // Para todo el texto va al estilo del texto, y vacío no se guarda.
    session.execute(setTextStyle, { ids: [id], patch: { link: 'https://a.b' } });
    expect(text().style.link).toBe('https://a.b');
    session.execute(setTextStyle, { ids: [id], patch: { link: '' } });
    expect('link' in text().style).toBe(false);
  });
});
