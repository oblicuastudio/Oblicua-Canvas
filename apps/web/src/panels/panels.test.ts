import { moveNodes, Session, sequentialIds, updateNodes } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import type { Paint } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ancestorsToExpand, dropMove, layerItems } from './layer-tree';
import {
  formatLetterSpacing,
  formatLineHeight,
  parseLetterSpacing,
  parseLineHeight,
} from './properties/text-values';
import {
  addStop,
  commonValue,
  convertPaint,
  fromOklch,
  MIXED,
  parseColor,
  removeStop,
  toHex,
  toOklch,
} from './properties/values';

const PAGE = 'page00000001';

function session() {
  return Session.fromFile(exampleFile(), { idGenerator: sequentialIds('p') });
}

describe('árbol de capas', () => {
  it('lo de más arriba va primero y solo se arman los hijos de lo desplegado', () => {
    const s = session();
    const closed = layerItems(s.doc, PAGE, new Set());
    expect(closed.map((item) => item.id)).toEqual(['line00000001', 'vector000001', 'frame0000001']);
    expect(closed[2]).toMatchObject({ hasChildren: true, children: [] });
    const open = layerItems(s.doc, PAGE, new Set(['frame0000001']));
    expect(open[2]?.children.map((item) => item.id)).toEqual([
      'group0000001',
      'text00000001',
      'rect00000001',
    ]);
  });

  it('despliega los contenedores de la selección', () => {
    const s = session();
    expect(ancestorsToExpand(s.doc, PAGE, ['star00000001', 'vector000001', 'nada'])).toEqual([
      'group0000001',
      'frame0000001',
    ]);
  });

  it('soltar arriba, abajo o adentro de una fila', () => {
    const s = session();
    // Arriba de la fila de la onda = delante de ella en el lienzo.
    const above = dropMove(s.doc, ['frame0000001'], 'vector000001', 'before');
    expect(above).toEqual({ ids: ['frame0000001'], parent: PAGE, index: 1 });
    s.execute(moveNodes, above as NonNullable<typeof above>);
    expect(s.doc.childrenOf(PAGE)).toEqual(['vector000001', 'frame0000001', 'line00000001']);

    const below = dropMove(s.doc, ['line00000001'], 'vector000001', 'after');
    expect(below).toEqual({ ids: ['line00000001'], parent: PAGE, index: 0 });

    // Encima de todo: sin índice.
    expect(dropMove(s.doc, ['vector000001'], 'line00000001', 'before')).toEqual({
      ids: ['vector000001'],
      parent: PAGE,
    });
    expect(dropMove(s.doc, ['vector000001'], 'group0000001', 'on')).toEqual({
      ids: ['vector000001'],
      parent: 'group0000001',
    });
  });

  it('no deja soltar adentro de una forma ni de sí mismo', () => {
    const s = session();
    expect(dropMove(s.doc, ['vector000001'], 'line00000001', 'on')).toBeUndefined();
    expect(dropMove(s.doc, ['frame0000001'], 'group0000001', 'on')).toBeUndefined();
    expect(dropMove(s.doc, ['frame0000001'], 'star00000001', 'before')).toBeUndefined();
    expect(dropMove(s.doc, ['vector000001'], 'vector000001', 'before')).toBeUndefined();
    expect(dropMove(s.doc, ['nada'], 'vector000001', 'before')).toBeUndefined();
    expect(dropMove(s.doc, ['vector000001'], 'nada', 'before')).toBeUndefined();
  });
});

describe('valores mixtos', () => {
  it('común, mixto o ausente', () => {
    const s = session();
    const opacity = (ids: string[]) =>
      commonValue(s.doc, ids, (node) => ('opacity' in node ? node.opacity : undefined));
    expect(opacity(['vector000001', 'line00000001'])).toBe(1);
    s.execute(updateNodes, { ids: ['line00000001'], props: { opacity: 0.5 } });
    expect(opacity(['vector000001', 'line00000001'])).toBe(MIXED);
    expect(opacity([PAGE])).toBeUndefined();
    // Compara estructuras, no identidades.
    expect(
      commonValue(s.doc, ['ellipse00001', 'star00000001'], (node) =>
        'size' in node ? node.size : undefined,
      ),
    ).toEqual({ width: 48, height: 48 });
  });
});

describe('colores', () => {
  it('HEX de ida y vuelta, con formatos cortos y nombres', () => {
    expect(toHex({ r: 1, g: 0.5, b: 0, a: 1 })).toBe('#FF8000');
    expect(toHex(parseColor('#f80') as NonNullable<ReturnType<typeof parseColor>>)).toBe('#FF8800');
    expect(toHex(parseColor('ff000080') as NonNullable<ReturnType<typeof parseColor>>)).toBe(
      '#FF0000',
    );
    expect(parseColor('ff000080')?.a).toBeCloseTo(0.5, 2);
    expect(parseColor('rebeccapurple')).toBeDefined();
    expect(parseColor('no es un color')).toBeUndefined();
    expect(parseColor('   ')).toBeUndefined();
  });

  it('OKLCH de ida y vuelta dentro de la gama', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (r, g, b) => {
          const back = fromOklch(toOklch({ r, g, b, a: 1 }), 1);
          expect(back.r).toBeCloseTo(r, 3);
          expect(back.g).toBeCloseTo(g, 3);
          expect(back.b).toBeCloseTo(b, 3);
        },
      ),
    );
  });

  it('un OKLCH fuera de la gama se lleva a sRGB', () => {
    const color = fromOklch({ l: 0.7, c: 0.4, h: 150 }, 0.5);
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(color.a).toBe(0.5);
    expect(toOklch({ r: 0.5, g: 0.5, b: 0.5, a: 1 }).h).toBe(0);
  });
});

describe('pinturas', () => {
  const solid: Paint = {
    type: 'solid',
    color: { r: 1, g: 0, b: 0, a: 1 },
    opacity: 0.8,
    visible: true,
    blendMode: 'multiply',
  };

  it('de sólido a gradiente y de vuelta, conservando opacidad y fusión', () => {
    const gradient = convertPaint(solid, 'radial-gradient');
    expect(gradient).toMatchObject({
      type: 'radial-gradient',
      opacity: 0.8,
      blendMode: 'multiply',
    });
    if (!('stops' in gradient)) throw new Error('se esperaba un gradiente');
    expect(gradient.stops.map((stop) => stop.color.a)).toEqual([1, 0]);
    expect(convertPaint(gradient, 'linear-gradient')).toMatchObject({ stops: gradient.stops });
    expect(convertPaint(gradient, 'solid')).toMatchObject({ type: 'solid', color: { r: 1, a: 1 } });
    expect(convertPaint(solid, 'solid')).toBe(solid);
  });

  it('agrega paradas en el tramo más largo y nunca deja menos de dos', () => {
    const gradient = convertPaint(solid, 'linear-gradient');
    if (!('stops' in gradient)) throw new Error('se esperaba un gradiente');
    const three = addStop(gradient);
    expect(three.stops.map((stop) => stop.position)).toEqual([0, 0.5, 1]);
    expect(three.stops[1]?.color.a).toBeCloseTo(0.5);
    const four = addStop(three);
    expect(four.stops).toHaveLength(4);
    expect(removeStop(three, 1).stops).toHaveLength(2);
    expect(removeStop(gradient, 0).stops).toHaveLength(2);
  });
});

describe('interlineado y espaciado del panel de texto', () => {
  it('lee "Auto", px y porcentajes, y los vuelve a mostrar', () => {
    expect(parseLineHeight('Auto')).toEqual({ unit: 'auto' });
    expect(parseLineHeight('')).toEqual({ unit: 'auto' });
    expect(parseLineHeight('24')).toEqual({ unit: 'px', value: 24 });
    expect(parseLineHeight('120 %')).toEqual({ unit: 'percent', value: 120 });
    expect(parseLineHeight('1,5')).toEqual({ unit: 'px', value: 1.5 });
    expect(parseLineHeight('-3')).toBeUndefined();
    expect(formatLineHeight({ unit: 'percent', value: 120 })).toBe('120%');
    expect(formatLineHeight({ unit: 'auto' })).toBe('auto');

    expect(parseLetterSpacing('2')).toEqual({ unit: 'px', value: 2 });
    expect(parseLetterSpacing('-5%')).toEqual({ unit: 'percent', value: -5 });
    expect(parseLetterSpacing('')).toEqual({ unit: 'percent', value: 0 });
    expect(parseLetterSpacing('hola')).toBeUndefined();
    expect(formatLetterSpacing({ unit: 'px', value: 1.25 })).toBe('1.25 px');
  });
});
