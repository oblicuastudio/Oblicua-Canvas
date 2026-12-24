import {
  createNode,
  groupNodes,
  type NodeId,
  type Rect,
  Session,
  sequentialIds,
  transformNodes,
  updateNodes,
} from '@oblicua-canvas/core';
import { loadLayoutEngine, type TaffyLayoutEngine } from '@oblicua-canvas/layout';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  addAutoLayout,
  dragNodes,
  patchLayout,
  setResizing,
  stepInLayout,
  tidyNodes,
} from './commands';
import { inferLayout, inferPadding } from './infer-layout';

let engine: TaffyLayoutEngine;
beforeAll(async () => {
  engine = await loadLayoutEngine();
});

/** Mide 10 px por letra y 20 por renglón: alcanza para ver si un texto cambia de renglón. */
const measurer = {
  measure: (node: { characters: string; autoResize: string; size: { width: number } }) => {
    const width = node.characters.length * 10;
    if (node.autoResize !== 'height') return { width, height: 20 };
    return { width, height: Math.ceil(width / Math.max(10, node.size.width)) * 20 };
  },
};

function setup() {
  const session = Session.create({ idGenerator: sequentialIds('n') });
  session.setLayoutEngine(engine);
  session.setTextMeasurer(measurer as never);
  const add = (type: string, box: Rect, props: object = {}, parent?: NodeId) =>
    session.execute(createNode, {
      type,
      props: {
        transform: [1, 0, 0, 1, box.x, box.y],
        size: { width: box.width, height: box.height },
        ...props,
      },
      ...(parent ? { parent } : {}),
    } as never) as NodeId;
  const box = (id: NodeId) => {
    const b = session.doc.worldBounds(id);
    return b ? [b.x, b.y, b.width, b.height].map(Math.round) : [];
  };
  const node = (id: NodeId) => session.doc.require(id) as never as Record<string, never>;
  return { session, add, box, node };
}
const r = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });

describe('adivinar el auto-layout', () => {
  it('saca la dirección, el orden, el espacio y la alineación de las capas', () => {
    expect(inferLayout([r(100, 5, 40, 30), r(0, 0, 80, 40)])).toMatchObject({
      mode: 'horizontal',
      order: [1, 0],
      gap: 20,
      counterAlign: 'center',
    });
    expect(inferLayout([r(0, 0, 80, 20), r(0, 36, 50, 20), r(0, 72, 60, 20)])).toMatchObject({
      mode: 'vertical',
      gap: 16,
      counterAlign: 'start',
    });
  });

  it('varias filas se envuelven, y una sola capa usa el espacio de siempre', () => {
    const gallery = [r(0, 0, 50, 50), r(60, 0, 50, 50), r(60, 70, 50, 50), r(0, 70, 50, 50)];
    expect(inferLayout(gallery)).toMatchObject({
      mode: 'horizontal',
      wrap: true,
      gap: 10,
      counterGap: 20,
      order: [0, 1, 3, 2],
    });
    expect(inferLayout([r(0, 0, 10, 10)]).gap).toBe(10);
  });

  it('con márgenes parecidos el marco se ajusta; si sobra lugar, conserva su tamaño', () => {
    expect(inferPadding(16, 16)).toEqual({ start: 16, end: 16, hug: true });
    expect(inferPadding(24, 400)).toEqual({ start: 24, end: 24, hug: false });
  });
});

describe('auto-layout como en Figma', () => {
  it('agregarlo a una tarjeta no mueve nada', () => {
    const { session, add, box, node } = setup();
    const card = add('frame', r(0, 0, 232, 132));
    const button = add('rectangle', r(16, 84, 200, 32), {}, card);
    const title = add('rectangle', r(16, 16, 200, 56), {}, card);
    session.execute(addAutoLayout, { ids: [card], name: 'Marco' });
    expect(node(card).layout).toMatchObject({
      mode: 'vertical',
      gap: 12,
      padding: { top: 16, right: 16, bottom: 16, left: 16 },
      sizing: { horizontal: 'hug', vertical: 'hug' },
    });
    expect([card, title, button].map(box)).toEqual([
      [0, 0, 232, 132],
      [16, 16, 200, 56],
      [16, 84, 200, 32],
    ]);
  });

  it('una pantalla a medio llenar conserva su tamaño', () => {
    const { session, add, box } = setup();
    const screen = add('frame', r(0, 0, 402, 874));
    const header = add('rectangle', r(24, 60, 354, 80), {}, screen);
    session.execute(addAutoLayout, { ids: [screen], name: 'Marco' });
    expect(box(screen)).toEqual([0, 0, 402, 874]);
    expect(box(header)).toEqual([24, 60, 354, 80]);
  });

  it('las capas encimadas no se mueven y las filas distintas van en su propio marco', () => {
    const { session, add, box, node } = setup();
    const screen = add('frame', r(0, 0, 402, 874));
    const background = add('rectangle', r(0, 0, 402, 874), {}, screen);
    const title = add('rectangle', r(24, 60, 120, 30), {}, screen);
    const avatar = add('ellipse', r(338, 55, 40, 40), {}, screen);
    const card = add('rectangle', r(24, 115, 354, 100), {}, screen);
    const all = [screen, background, title, avatar, card];
    const before = all.map(box);
    session.execute(addAutoLayout, { ids: [screen], name: 'Marco' });
    expect(all.map(box)).toEqual(before);
    expect(node(background).layoutChild).toMatchObject({ absolute: true });
    const row = session.doc.parentOf(title) as NodeId;
    expect(session.doc.childrenOf(row)).toEqual([title, avatar]);
    expect(node(row).layout).toMatchObject({ mode: 'horizontal', primaryAlign: 'space-between' });
    expect(session.doc.childrenOf(screen)).toEqual([background, row, card]);
    session.undo();
    expect(session.doc.childrenOf(screen)).toEqual([background, title, avatar, card]);
  });

  it('una tarjeta con capas encimadas y márgenes distintos queda igual', () => {
    const { session, add, box } = setup();
    const screen = add('frame', r(0, 0, 402, 874));
    const layers = [
      ['rectangle', r(24, 100, 354, 120)],
      ['text', r(40, 116, 40, 20), { characters: 'Hola' }],
      ['ellipse', r(320, 130, 40, 40)],
      ['rectangle', r(24, 232, 354, 60)],
      ['text', r(24, 340, 60, 20), { characters: 'Total:' }],
      ['text', r(338, 340, 40, 20), { characters: '$ 12' }],
      ['rectangle', r(101, 800, 200, 5)],
      ['rectangle', r(24, 700, 354, 50)],
    ] as const;
    const ids = layers.map(([type, b, props]) => add(type, b, props, screen));
    const before = ids.map(box);
    session.execute(addAutoLayout, { ids: [screen], name: 'Marco' });
    expect(ids.map(box)).toEqual(before);
    expect(box(screen)).toEqual([0, 0, 402, 874]);
    session.undo();
    expect(session.doc.childrenOf(screen)).toEqual(ids);
  });

  it('un adorno que se sale del marco sigue adelante y atrás de lo mismo', () => {
    const { session, add, box } = setup();
    const screen = add('frame', r(0, 0, 402, 874));
    const cover = add('rectangle', r(0, 0, 402, 300), {}, screen);
    const glow = add('ellipse', r(-60, -40, 260, 260), {}, screen);
    const plate = add('ellipse', r(120, 80, 160, 160), {}, screen);
    const title = add('rectangle', r(24, 340, 200, 40), {}, screen);
    const badge = add('rectangle', r(-10, 345, 60, 20), {}, screen);
    const all = [cover, glow, plate, title, badge];
    const before = all.map(box);
    session.execute(addAutoLayout, { ids: [screen], name: 'Marco' });
    expect(all.map(box)).toEqual(before);
    expect(session.doc.descendants(screen).filter((id) => all.includes(id))).toEqual(all);
    session.undo();
    expect(session.doc.childrenOf(screen)).toEqual(all);
  });

  it('un fondo con un texto encima pasa a ser un botón que crece', () => {
    const { session, add, box } = setup();
    const back = add('rectangle', r(0, 0, 80, 40), { cornerRadius: 12 });
    const text = add('text', r(20, 10, 40, 20), { characters: 'Hola' });
    const button = session.execute(addAutoLayout, { ids: [back, text], name: 'Marco' });
    expect(session.doc.childrenOf(button)).toEqual([text]);
    expect(box(button)).toEqual([0, 0, 80, 40]);
    session.execute(updateNodes, { ids: [text], props: { characters: 'Hola a todos' } });
    expect(box(button)).toEqual([0, 0, 160, 40]);
  });

  it('un texto suelto pasa a ser un botón con margen, que crece con lo escrito', () => {
    const { session, add, box } = setup();
    const text = add('text', r(100, 100, 40, 20), { characters: 'Hola' });
    const button = session.execute(addAutoLayout, { ids: [text], name: 'Marco' });
    expect(box(button)).toEqual([90, 90, 60, 40]);
    expect(box(text)).toEqual([100, 100, 40, 20]);
  });

  it('un texto que llena el ancho cambia de renglón y empuja a los de abajo', () => {
    const { session, add, box, node } = setup();
    const card = add('frame', r(0, 0, 100, 200), {
      layout: { mode: 'vertical', gap: 10, sizing: { horizontal: 'fixed', vertical: 'hug' } },
    });
    const text = add('text', r(0, 0, 10, 10), { characters: 'x'.repeat(25) }, card);
    const below = add('rectangle', r(0, 0, 50, 30), {}, card);
    expect(box(text)).toEqual([0, 0, 250, 20]);
    session.execute(setResizing, { ids: [text], axis: 'horizontal', value: 'fill' });
    expect(node(text).autoResize).toBe('height');
    expect(box(text)).toEqual([0, 0, 100, 60]);
    expect(box(below)).toEqual([0, 70, 50, 30]);
    expect(box(card)).toEqual([0, 0, 100, 100]);
    // Angostar la tarjeta lo vuelve a acomodar.
    session.execute(transformNodes, { ids: [card], matrix: [0.5, 0, 0, 1, 0, 0] });
    expect(box(text)).toEqual([0, 0, 50, 100]);
    expect(box(below)[1]).toBe(110);
    session.undo();
    session.undo();
    expect(box(text)).toEqual([0, 0, 250, 20]);
  });

  it('los grupos y las capas giradas ocupan su lugar', () => {
    const { session, add, box } = setup();
    const row = add('frame', r(0, 0, 10, 10), {
      layout: { mode: 'horizontal', gap: 10, sizing: { horizontal: 'hug', vertical: 'hug' } },
    });
    const icon = add('rectangle', r(5, 5, 40, 20), {}, row);
    const group = session.execute(groupNodes, { ids: [icon] });
    // Girada 90°: ocupa 20 × 60.
    const turned = add('rectangle', r(0, 0, 60, 20), { transform: [0, 1, -1, 0, 0, 0] }, row);
    const last = add('rectangle', r(0, 0, 30, 30), {}, row);
    expect([group, turned, last].map(box)).toEqual([
      [0, 0, 40, 20],
      [50, 0, 20, 60],
      [80, 0, 30, 30],
    ]);
    expect(box(row)).toEqual([0, 0, 110, 60]);
  });

  it('llenar un marco ajustado lo deja fijo, y nada se aplasta', () => {
    const { session, add, box, node } = setup();
    const row = add('frame', r(0, 0, 10, 10), {
      layout: { mode: 'horizontal', gap: 10, sizing: { horizontal: 'hug', vertical: 'hug' } },
    });
    const a = add('rectangle', r(0, 0, 50, 20), {}, row);
    const b = add('rectangle', r(0, 0, 50, 40), {}, row);
    session.execute(setResizing, { ids: [a], axis: 'horizontal', value: 'fill' });
    expect(node(row).layout).toMatchObject({ sizing: { horizontal: 'fixed', vertical: 'hug' } });
    expect([row, a, b].map(box)).toEqual([
      [0, 0, 110, 40],
      [0, 0, 50, 20],
      [60, 0, 50, 40],
    ]);
    // En el otro eje, el hermano da el alto: el marco sigue ajustado.
    session.execute(setResizing, { ids: [a], axis: 'vertical', value: 'fill' });
    expect(node(row).layout).toMatchObject({ sizing: { vertical: 'hug' } });
    expect(box(a)).toEqual([0, 0, 50, 40]);
    // Ajustar otra vez el marco deja fijo al que llenaba.
    session.execute(setResizing, { ids: [row], axis: 'horizontal', value: 'hug' });
    expect(node(a).layoutChild).toMatchObject({ horizontal: 'fixed' });
    expect(box(row)).toEqual([0, 0, 110, 40]);
    // Y estirarlo a mano también.
    session.execute(setResizing, { ids: [a], axis: 'horizontal', value: 'fill' });
    session.execute(transformNodes, { ids: [a], matrix: [2, 0, 0, 1, 0, 0] });
    expect(box(a)).toEqual([0, 0, 100, 40]);
  });

  it('en una grilla, cada capa se alinea dentro de su celda', () => {
    const { add, box } = setup();
    const grid = add('frame', r(0, 0, 210, 100), {
      layout: {
        mode: 'grid',
        gap: 10,
        columns: ['1fr', '1fr'],
        rows: [100],
        primaryAlign: 'center',
        counterAlign: 'end',
        sizing: { horizontal: 'fixed', vertical: 'fixed' },
      },
    });
    const a = add('rectangle', r(0, 0, 20, 20), {}, grid);
    const b = add('rectangle', r(0, 0, 20, 20), {}, grid);
    expect([a, b].map(box)).toEqual([
      [40, 80, 20, 20],
      [150, 80, 20, 20],
    ]);
  });

  it('ordenar deja una fila o una grilla pareja', () => {
    const { session, add, box } = setup();
    const row = [r(0, 0, 40, 40), r(55, 3, 40, 40), r(101, -2, 40, 40)].map((b) =>
      add('rectangle', b),
    );
    session.execute(tidyNodes, { ids: row });
    expect(row.map(box)).toEqual([
      [0, -2, 40, 40],
      [46, -2, 40, 40],
      [92, -2, 40, 40],
    ]);
    const grid = [r(0, 500, 40, 40), r(52, 504, 60, 40), r(3, 560, 40, 40), r(50, 556, 40, 40)].map(
      (b) => add('rectangle', b),
    );
    session.execute(tidyNodes, { ids: grid });
    const [a, b, c, d] = grid.map(box) as number[][];
    expect([a?.[0], c?.[0]]).toEqual([0, 0]);
    expect(b?.[0]).toBe(d?.[0]);
    expect(a?.[1]).toBe(b?.[1]);
    expect(c?.[1]).toBe(d?.[1]);
  });

  it('soltar algo de afuera entra en el lugar del puntero', () => {
    const { session, add } = setup();
    const list = add('frame', r(0, 0, 100, 300), {
      layout: { mode: 'vertical', gap: 10, sizing: { horizontal: 'fixed', vertical: 'fixed' } },
    });
    const a = add('rectangle', r(0, 0, 50, 40), {}, list);
    const b = add('rectangle', r(0, 0, 50, 40), {}, list);
    const loose = add('rectangle', r(500, 0, 50, 20));
    session.execute(dragNodes, { ids: [loose], dx: -500, dy: 36, duplicate: false, parent: list });
    expect(session.doc.childrenOf(list)).toEqual([a, loose, b]);
  });

  it('en varias filas se reordena como se lee, y las flechas cambian el orden', () => {
    const { session, add } = setup();
    const grid = add('frame', r(0, 0, 110, 200), {
      layout: { mode: 'grid', gap: 10, counterGap: 10, columns: [50, 50] },
    });
    const [a, b, c, d] = [0, 1, 2, 3].map(() => add('rectangle', r(0, 0, 50, 50), {}, grid)) as [
      NodeId,
      NodeId,
      NodeId,
      NodeId,
    ];
    const order = () => session.doc.childrenOf(grid);
    // El último, sobre la derecha del primero.
    session.execute(dragNodes, { ids: [d], dx: -30, dy: -60, duplicate: false, parent: grid });
    expect(order()).toEqual([a, d, b, c]);
    session.execute(stepInLayout, { ids: [d], dx: 1, dy: 0 });
    expect(order()).toEqual([a, b, d, c]);
    session.execute(stepInLayout, { ids: [d], dx: 0, dy: -1 });
    expect(order()).toEqual([d, a, b, c]);
    session.execute(stepInLayout, { ids: [d], dx: -1, dy: 0 });
    expect(order()).toEqual([d, a, b, c]);
    session.execute(patchLayout, { ids: [grid], key: 'layout', patch: { mode: 'vertical' } });
    session.execute(stepInLayout, { ids: [d], dx: 0, dy: 1 });
    expect(order()).toEqual([a, d, b, c]);
  });
});
