import {
  createNode,
  Session,
  sequentialIds,
  transformNodes,
  updateNodes,
} from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadLayoutEngine, type TaffyLayoutEngine } from './index';

const PAGE = 'page00000001';
let engine: TaffyLayoutEngine;

beforeAll(async () => {
  engine = await loadLayoutEngine();
});

/** Un marco con auto-layout horizontal (gap 10, padding 5) y dos rectángulos de 50 y 30. */
function row(sizing: { horizontal: 'fixed' | 'hug'; vertical: 'fixed' | 'hug' }) {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('l') });
  session.setLayoutEngine(engine);
  const frame = session.execute(createNode, {
    type: 'frame',
    parent: PAGE,
    props: {
      transform: [1, 0, 0, 1, 1000, 0],
      size: { width: 300, height: 100 },
      layout: {
        mode: 'horizontal',
        gap: 10,
        padding: { top: 5, right: 5, bottom: 5, left: 5 },
        sizing,
      },
    },
  });
  const make = (width: number, height: number) =>
    session.execute(createNode, {
      type: 'rectangle',
      parent: frame,
      props: { size: { width, height } },
    });
  const a = make(50, 20);
  const b = make(30, 40);
  return { session, frame, a, b };
}

describe('auto-layout con Taffy', () => {
  it('acomoda en fila con gap y padding; ajustar al contenido da el tamaño justo', () => {
    const { session, frame, a, b } = row({ horizontal: 'hug', vertical: 'hug' });
    const doc = session.doc;
    expect(doc.require(a)).toMatchObject({ transform: [1, 0, 0, 1, 5, 5] });
    expect(doc.require(b)).toMatchObject({ transform: [1, 0, 0, 1, 65, 5] });
    expect(doc.require(frame)).toMatchObject({ size: { width: 100, height: 50 } });
  });

  it('llenar reparte el espacio que sobra; alinear al centro centra en el otro eje', () => {
    const { session, frame, a, b } = row({ horizontal: 'fixed', vertical: 'fixed' });
    session.execute(updateNodes, {
      ids: [b],
      props: { layoutChild: { horizontal: 'fill', vertical: 'fixed', absolute: false } },
    });
    const layout = session.doc.require(frame);
    session.execute(updateNodes, {
      ids: [frame],
      props: { layout: { ...('layout' in layout ? layout.layout : {}), counterAlign: 'center' } },
    });
    const doc = session.doc;
    // 300 - 5 - 5 - 50 - 10 = 230 para el que llena.
    expect(doc.require(b)).toMatchObject({ size: { width: 230, height: 40 } });
    expect(doc.require(a)).toMatchObject({ transform: [1, 0, 0, 1, 5, 40] });
  });

  it('agregar, ocultar o reordenar hijos vuelve a acomodar; redimensionar fija el tamaño', () => {
    const { session, frame, a, b } = row({ horizontal: 'hug', vertical: 'hug' });
    session.execute(updateNodes, { ids: [a], props: { visible: false } });
    expect(session.doc.require(b)).toMatchObject({ transform: [1, 0, 0, 1, 5, 5] });
    expect(session.doc.require(frame)).toMatchObject({ size: { width: 40 } });
    // Estirar a mano un marco que se ajustaba lo deja fijo en ese eje.
    session.execute(transformNodes, { ids: [frame], matrix: [2, 0, 0, 1, -1000, 0] });
    const node = session.doc.require(frame);
    expect('layout' in node && node.layout?.sizing).toEqual({
      horizontal: 'fixed',
      vertical: 'hug',
    });
    expect(node).toMatchObject({ size: { width: 80 } });
  });
});

describe('constraints', () => {
  it('al redimensionar un marco sin auto-layout, cada hijo sigue su constraint', () => {
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('c') });
    const frame = session.execute(createNode, {
      type: 'frame',
      parent: PAGE,
      props: { transform: [1, 0, 0, 1, 0, 1000], size: { width: 200, height: 100 } },
    });
    const make = (constraints: object) =>
      session.execute(createNode, {
        type: 'rectangle',
        parent: frame,
        props: { transform: [1, 0, 0, 1, 20, 20], size: { width: 40, height: 40 }, constraints },
      });
    const right = make({ horizontal: 'right', vertical: 'bottom' });
    const stretch = make({ horizontal: 'left-right', vertical: 'top' });
    const center = make({ horizontal: 'center', vertical: 'center' });
    const fixed = make({ horizontal: 'left', vertical: 'top' });
    // El marco pasa de 200 × 100 a 300 × 200.
    session.execute(transformNodes, { ids: [frame], matrix: [1.5, 0, 0, 2, 0, -1000] });
    const doc = session.doc;
    expect(doc.require(right)).toMatchObject({ transform: [1, 0, 0, 1, 120, 120] });
    expect(doc.require(stretch)).toMatchObject({ size: { width: 140, height: 40 } });
    expect(doc.require(center)).toMatchObject({ transform: [1, 0, 0, 1, 70, 70] });
    expect(doc.require(fixed)).toMatchObject({ transform: [1, 0, 0, 1, 20, 20] });
  });
});

describe('grilla', () => {
  it('ubica los hijos en celdas, con fracciones, gap y lugares fijos', () => {
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('g') });
    session.setLayoutEngine(engine);
    const grid = session.execute(createNode, {
      type: 'frame',
      parent: PAGE,
      props: {
        transform: [1, 0, 0, 1, 0, 2000],
        size: { width: 310, height: 200 },
        layout: {
          mode: 'grid',
          columns: [100, '1fr', '2fr'],
          rows: [50, 50],
          gap: 10,
          counterGap: 20,
          sizing: { horizontal: 'fixed', vertical: 'fixed' },
        },
      },
    });
    const cell = (props: object = {}) =>
      session.execute(createNode, {
        type: 'rectangle',
        parent: grid,
        props: { size: { width: 10, height: 10 }, ...props },
      });
    const first = cell();
    const second = cell({
      layoutChild: { horizontal: 'fill', vertical: 'fill', absolute: false },
    });
    const placed = cell({
      layoutChild: {
        horizontal: 'fill',
        vertical: 'fixed',
        absolute: false,
        gridColumn: { start: 2, span: 2 },
        gridRow: { start: 2, span: 1 },
      },
    });
    const doc = session.doc;
    // 310 - 100 - 2 × 10 = 190 → 1fr ≈ 63 y 2fr ≈ 127 (Taffy redondea a píxeles).
    expect(doc.require(first)).toMatchObject({ transform: [1, 0, 0, 1, 0, 0] });
    expect(doc.require(second)).toMatchObject({
      transform: [1, 0, 0, 1, 110, 0],
      size: { width: 63, height: 50 },
    });
    expect(doc.require(placed)).toMatchObject({
      transform: [1, 0, 0, 1, 110, 70],
      size: { width: 200, height: 10 },
    });
  });
});
