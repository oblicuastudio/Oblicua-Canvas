import { createNode, type NodeId, Session, sequentialIds } from '@oblicua-canvas/core';
import { loadLayoutEngine, type TaffyLayoutEngine } from '@oblicua-canvas/layout';
import { Scene } from '@oblicua-canvas/renderer';
import { beforeAll, describe, expect, it } from 'vitest';
import { Interaction, type PointerInfo } from './interaction';
import { type SpacingZone, spacingPatch, spacingZones } from './spacing';

let engine: TaffyLayoutEngine;
beforeAll(async () => {
  engine = await loadLayoutEngine();
});

function setup(layout: object, count = 2, size = { width: 300, height: 200 }) {
  const session = Session.create({ idGenerator: sequentialIds('n') });
  session.setLayoutEngine(engine);
  const frame = session.execute(createNode, {
    type: 'frame',
    props: { size, transform: [1, 0, 0, 1, 100, 100], layout },
  } as never) as NodeId;
  for (let i = 0; i < count; i++) {
    session.execute(createNode, {
      type: 'rectangle',
      parent: frame,
      props: { size: { width: 50, height: 40 } },
    });
  }
  session.select([frame]);
  const zones = () => spacingZones(session.doc, frame);
  return { session, frame, zones };
}
const fixed = { horizontal: 'fixed', vertical: 'fixed' };
const padding = { top: 10, right: 20, bottom: 30, left: 40 };
const rects = (zones: SpacingZone[], field: string) =>
  zones
    .filter((zone) => zone.field === field)
    .map(({ rect }) => [rect.x, rect.y, rect.width, rect.height]);

describe('zonas de los espacios', () => {
  it('los márgenes y el espacio entre capas de una fila', () => {
    const { zones } = setup({ mode: 'horizontal', gap: 12, padding, sizing: fixed }, 3);
    expect(rects(zones(), 'left')).toEqual([[0, 0, 40, 200]]);
    expect(rects(zones(), 'bottom')).toEqual([[0, 170, 300, 30]]);
    expect(rects(zones(), 'gap')).toEqual([
      [90, 10, 12, 160],
      [152, 10, 12, 160],
    ]);
  });

  it('en varias filas y en una grilla hay dos espacios distintos', () => {
    const wrap = setup(
      { mode: 'horizontal', wrap: true, gap: 10, counterGap: 16, sizing: fixed },
      4,
      { width: 120, height: 200 },
    );
    expect(rects(wrap.zones(), 'gap')).toEqual([
      [50, 0, 10, 40],
      [50, 56, 10, 40],
    ]);
    expect(rects(wrap.zones(), 'counterGap')).toEqual([[0, 40, 120, 16]]);
    const grid = setup(
      { mode: 'grid', columns: [100, 100], rows: [60, 60], gap: 10, counterGap: 16, sizing: fixed },
      4,
    );
    // Las capas no llenan la celda: la franja está entre las celdas, no entre las capas.
    expect(rects(grid.zones(), 'gap')).toEqual([[100, 0, 10, 200]]);
    expect(rects(grid.zones(), 'counterGap')).toEqual([[0, 60, 300, 16]]);
  });

  it('con el espacio repartido no se arrastra, y sin auto-layout no hay zonas', () => {
    const { zones } = setup({
      mode: 'horizontal',
      primaryAlign: 'space-between',
      sizing: fixed,
    });
    expect(rects(zones(), 'gap')).toEqual([]);
    const { session, frame } = setup({ mode: 'vertical' });
    session.undo();
    expect(spacingZones(session.doc, frame)).toHaveLength(4);
  });

  it('Alt suma el margen de enfrente, Alt+Mayús los cuatro y Mayús va de a 10', () => {
    const zone = (field: string, sign: 1 | -1, value: number) =>
      ({ field, sign, value }) as SpacingZone;
    const keys = (alt: boolean, shift: boolean) => ({ alt, shift });
    expect(spacingPatch(zone('right', -1, 20), -6.4, keys(false, false)).patch).toEqual({
      padding: { right: 26 },
    });
    expect(spacingPatch(zone('left', 1, 20), 5, keys(true, false)).patch).toEqual({
      padding: { left: 25, right: 25 },
    });
    expect(spacingPatch(zone('top', 1, 20), 5, keys(true, true)).patch).toEqual({
      padding: { top: 25, right: 25, bottom: 25, left: 25 },
    });
    expect(spacingPatch(zone('gap', 1, 12), 11, keys(false, true)).patch).toEqual({ gap: 20 });
    expect(spacingPatch(zone('gap', 1, 12), -99, keys(false, false)).patch).toEqual({ gap: 0 });
  });
});

describe('arrastrarlos en el lienzo', () => {
  function pointer(layout: object) {
    const { session, frame } = setup(layout);
    const scene = Scene.fromDocument(session.doc);
    session.onChange((event) => scene.apply(session.doc, event.patches));
    const written: string[] = [];
    const interaction = new Interaction({
      session,
      scene,
      zoom: () => 1,
      view: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
      tool: () => 'move',
      setTool: () => undefined,
      label: () => '',
      defaultText: () => '',
      changed: () => undefined,
      editSpacing: (field) => written.push(field),
    });
    const at = (x: number, y: number): PointerInfo => ({
      page: { x, y },
      shift: false,
      alt: false,
      mod: false,
    });
    const layoutNow = () => (session.doc.require(frame) as { layout: { gap: number } }).layout;
    return { session, interaction, at, layoutNow, written };
  }
  const row = { mode: 'horizontal', gap: 20, padding, sizing: fixed };

  it('se ven con el puntero adentro, y arrastrar es un solo paso', () => {
    const { session, interaction, at, layoutNow } = pointer(row);
    expect(interaction.view().spacing).toBeUndefined();
    interaction.pointerMove(at(380, 250));
    expect(interaction.view().spacing?.handles).toHaveLength(5);
    expect(interaction.view().spacing?.zones).toHaveLength(0);
    // El espacio está en x = 100 + 40 + 50 … + 20, y su manija en el medio (y = 190).
    interaction.pointerMove(at(200, 190));
    expect(interaction.view()).toMatchObject({
      cursor: 'ew-resize',
      spacing: { label: { value: 20 } },
    });
    interaction.pointerDown(at(200, 190));
    interaction.pointerMove(at(210, 190));
    interaction.pointerMove(at(215, 190));
    expect(layoutNow().gap).toBe(35);
    interaction.pointerUp(at(215, 190));
    session.undo();
    expect(layoutNow().gap).toBe(20);
    interaction.pointerMove(at(900, 900));
    expect(interaction.view().spacing).toBeUndefined();
  });

  it('un clic pide escribir el valor, y Esc corta el arrastre', () => {
    const { interaction, at, layoutNow, written } = pointer(row);
    interaction.pointerDown(at(200, 190));
    interaction.pointerUp(at(200, 190));
    expect(written).toEqual(['gap']);
    interaction.pointerDown(at(200, 190));
    interaction.pointerMove(at(260, 190));
    expect(layoutNow().gap).toBe(80);
    interaction.cancel();
    expect(layoutNow().gap).toBe(20);
  });
});
