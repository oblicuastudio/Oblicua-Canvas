import { createNode, type NodeId, Session, sequentialIds, updateNodes } from '@oblicua-canvas/core';
import type { VectorNetwork } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import {
  avatars,
  BUILTIN_PLUGINS,
  buttonSet,
  calendar,
  chart,
  cleanUp,
  confetti,
  contrastCheck,
  darkMode,
  designReview,
  deviceMockup,
  fillerText,
  flowArrows,
  gradients,
  isometric,
  organicShapes,
  palette,
  patterns,
  qrCode,
  redlines,
  renameLayers,
  repeat,
  replaceFonts,
  sampleData,
  selectSimilar,
  softShadows,
  table,
  typeScale,
  wireframes,
} from './builtin/index';
import type { PluginEnvironment } from './host';
import type { PluginBundle } from './manifest';
import { PluginSandbox } from './sandbox';

/** Los plugins incluidos (ADR 0087), corriendo de verdad en el sandbox. */

const VIEW = { x: 1000, y: 500, width: 800, height: 600 };

async function open(
  plugin: PluginBundle,
  session = Session.create({ idGenerator: sequentialIds('n') }),
) {
  const notes: { message: string; error: boolean }[] = [];
  const toUi: Record<string, unknown>[] = [];
  const env: PluginEnvironment = {
    notify: (message, options) => notes.push({ message, error: options.error === true }),
    postToUi: (message) => toUi.push(message as Record<string, unknown>),
    viewport: () => VIEW,
  };
  const sandbox = await PluginSandbox.start(session, plugin, env);
  return {
    session,
    sandbox,
    notes,
    toUi,
    send: (message: unknown) => sandbox.receiveUiMessage(message),
  };
}

type Loose = Record<string, unknown> & { characters: string; name: string };
const node = (s: Session, id: NodeId | undefined) =>
  s.doc.require(id as NodeId) as unknown as Loose;
const top = (s: Session) => s.doc.childrenOf(s.currentPage);
function deep(s: Session, root: NodeId): Loose[] {
  return s.doc.childrenOf(root).flatMap((id) => [node(s, id), ...deep(s, id)]);
}
function add(
  s: Session,
  type: 'text' | 'rectangle' | 'frame' | 'group',
  props: object,
  parent?: NodeId,
) {
  return s.execute(createNode, {
    type,
    props: { size: { width: 100, height: 20 }, ...props } as never,
    select: false,
    ...(parent ? { parent } : {}),
  });
}
const at = (x: number, y: number) => [1, 0, 0, 1, x, y];
const solid = (r: number, g = r, b = r) => [{ type: 'solid', color: { r, g, b, a: 1 } }];

describe('plugins incluidos', () => {
  it('tienen id, nombre y descripción propios, y ninguno sale a la red ni ve otras páginas', () => {
    const ids = BUILTIN_PLUGINS.map(({ manifest }) => manifest.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { manifest } of BUILTIN_PLUGINS) {
      expect(manifest.description).toBeTruthy();
      expect(manifest.network).toEqual([]);
      expect(manifest.access).toBe('page');
    }
  });

  it('texto de relleno: llena lo elegido, en un paso, o crea un texto', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const a = add(s, 'text', { characters: 'uno' });
    const frame = add(s, 'frame', {});
    const b = add(s, 'text', { characters: 'dos' }, frame);
    s.select([a, frame]);
    const { send, notes } = await open(fillerText, s);
    send({ type: 'fill', language: 'latin', unit: 'words', count: 7 });
    expect(node(s, a).characters).toMatch(/^Lorem ipsum dolor sit amet( \w+){2}$/);
    expect(node(s, b).characters.split(' ')).toHaveLength(7);
    expect(notes.at(-1)?.message).toBe('2 textos rellenados');
    s.undo();
    expect([node(s, a).characters, node(s, b).characters]).toEqual(['uno', 'dos']);

    s.select([]);
    send({ type: 'fill', language: 'spanish', unit: 'paragraphs', count: 2 });
    const created = node(s, s.selection[0]);
    expect(created.characters.split('\n\n')).toHaveLength(2);
    // Queda en lo que se está viendo.
    const box = s.doc.worldBounds(s.selection[0] as NodeId);
    expect(box?.x).toBeGreaterThanOrEqual(VIEW.x);
  });

  it('datos de ejemplo: uno distinto en cada texto, de arriba hacia abajo', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const low = add(s, 'text', { characters: 'x', transform: at(0, 100) });
    const high = add(s, 'text', { characters: 'x', transform: at(0, 0) });
    const { send, notes } = await open(sampleData, s);
    send({ kind: 'name' });
    expect(notes.at(-1)?.error).toBe(true);
    s.select([low, high]);
    send({ kind: 'number' });
    expect([node(s, high).characters, node(s, low).characters]).toEqual(['1', '2']);
    send({ kind: 'name' });
    expect(node(s, high).characters).not.toBe(node(s, low).characters);
    send({ kind: 'email' });
    expect(node(s, low).characters).toMatch(/^[a-z]+\.[a-z]+@example\.com$/);
    send({ kind: 'price' });
    expect(node(s, low).characters).toMatch(/^\$ [\d.]+$/);
  });

  it('contraste: mide contra lo que hay detrás y corrige lo justo', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const card = add(s, 'frame', { size: { width: 400, height: 400 }, fills: solid(1) });
    const good = add(s, 'text', { characters: 'Bien', fills: solid(0) }, card);
    const bad = add(
      s,
      'text',
      { characters: 'Mal', fills: solid(0.7), transform: at(0, 40) },
      card,
    );
    // Blanco sobre un botón oscuro que es su hermano: se lee, aunque la tarjeta sea blanca.
    add(s, 'rectangle', { fills: solid(0.1), transform: at(0, 80) }, card);
    add(s, 'text', { characters: 'Botón', fills: solid(1), transform: at(0, 80) }, card);
    const { send, toUi } = await open(contrastCheck, s);
    expect(toUi.at(-1)).toMatchObject({ checked: 3, total: 1, items: [{ id: bad, goal: 4.5 }] });
    send({ type: 'fix' });
    expect(toUi.at(-1)).toMatchObject({ checked: 3, total: 0 });
    const fixed = (node(s, bad).fills as { color: { r: number } }[])[0]?.color.r ?? 0;
    expect(fixed).toBeGreaterThan(0.3);
    expect(fixed).toBeLessThan(0.5);
    expect(node(s, good).fills).toMatchObject(solid(0));
    s.undo();
    expect(node(s, bad).fills).toMatchObject(solid(0.7));
  });

  it('paleta: una muestra por color, con su código', async () => {
    const { session: s, send } = await open(palette);
    send({ colors: ['#ffffff', '#8b2cf5', 'javascript:alert(1)'] });
    const texts = deep(s, top(s)[0] as NodeId).filter((n) => n.type === 'text');
    expect(texts.map((n) => n.characters)).toEqual(['#FFFFFF', '#8B2CF5']);
    // El código se lee sobre su color.
    expect(texts[0]?.fills).toMatchObject(solid(0));
    expect(texts[1]?.fills).toMatchObject(solid(1));
  });

  it('tabla: entiende planillas y CSV con comillas', async () => {
    const { session: s, send, notes } = await open(table);
    send({ text: 'Nombre,Precio\n"Pan, de campo",1.200\nTé,"900"', header: true });
    const texts = deep(s, top(s)[0] as NodeId).filter((n) => n.type === 'text');
    expect(texts.map((n) => n.characters)).toEqual([
      'Nombre',
      'Precio',
      'Pan, de campo',
      '1.200',
      'Té',
      '900',
    ]);
    expect(texts.map((n) => (n.style as { textAlign: string }).textAlign)).toEqual([
      'left',
      'right',
      'left',
      'right',
      'left',
      'right',
    ]);
    expect(notes.at(-1)?.message).toBe('Tabla de 3 × 2 creada');
  });

  it('tabla: la más grande que se admite entra en el tiempo de un turno', async () => {
    const { session: s, send, notes } = await open(table);
    const row = Array.from({ length: 12 }, (_, i) => `Celda ${i}`).join('\t');
    send({ text: Array.from({ length: 60 }, () => row).join('\n'), header: true });
    expect(notes.at(-1)).toEqual({ message: 'Tabla de 60 × 12 creada', error: false });
    expect(top(s)).toHaveLength(1);
  });

  it('gráficos: barras en proporción, líneas y dona; los datos malos se explican', async () => {
    const bars = await open(chart);
    bars.send({ kind: 'bars', text: 'Enero, 50\nFebrero, 100', color: '#8b2cf5' });
    const heights = deep(bars.session, top(bars.session)[0] as NodeId)
      .filter((n) => n.type === 'rectangle')
      .map((n) => (n.size as { height: number }).height);
    expect(heights[1]).toBeCloseTo((heights[0] ?? 0) * 2);

    const line = await open(chart);
    line.send({ kind: 'line', text: 'A: 1,5\nB: 1.200\nC: 3' });
    const all = deep(line.session, top(line.session)[0] as NodeId);
    expect(all.filter((n) => n.type === 'ellipse')).toHaveLength(3);
    expect(all.some((n) => n.characters === '1.200')).toBe(true);
    expect(all.some((n) => n.characters === '1,5')).toBe(true);

    for (const text of ['A, 1\nB, 1\nC, 2', 'Todo, 5']) {
      const donut = await open(chart);
      donut.send({ kind: 'donut', text });
      const rings = deep(donut.session, top(donut.session)[0] as NodeId).filter(
        (n) => n.type === 'vector',
      );
      expect(rings).toHaveLength(text.split('\n').length);
    }

    const bad = await open(chart);
    bad.send({ kind: 'bars', text: 'Enero, 50\nFebrero' });
    expect(bad.notes.at(-1)).toEqual({
      message: 'Falta un número (de cero para arriba) en «Febrero»',
      error: true,
    });
    expect(top(bad.session)).toHaveLength(0);
  });

  it('calendario: cada día cae donde corresponde', async () => {
    for (const [start, column] of [
      ['monday', 1],
      ['sunday', 2],
    ] as const) {
      const { session: s, send } = await open(calendar);
      // El 22 de diciembre de 2026 es martes.
      send({ month: '2026-12', start });
      const texts = deep(s, top(s)[0] as NodeId);
      const x = (text: string) =>
        (texts.find((n) => n.characters === text)?.transform as number[] | undefined)?.[4];
      expect(x('22')).toBe(24 + column * 48);
      expect(x('Mar')).toBe(x('22'));
      expect(texts.filter((n) => /^\d+$/.test(n.characters))).toHaveLength(31);
    }
  });

  it('código QR: un vector cerrado, con margen, y avisa lo que no se puede leer', async () => {
    const { session: s, send, notes } = await open(qrCode);
    send({ text: 'x'.repeat(5000), size: 320 });
    send({ text: 'https://example.com', size: 320, color: '#ffff00' });
    expect(notes.map((note) => note.error)).toEqual([true, true]);
    send({ text: 'https://example.com', size: 330, color: '#000000' });
    const [vector] = deep(s, top(s)[0] as NodeId);
    if (!vector) throw new Error('sin vector');
    const { vertices, segments, regions } = vector.network as VectorNetwork;
    // Versión 2 (25 módulos) más 4 de margen a cada lado: 10 px por módulo.
    expect(vector).toMatchObject({ size: { width: 250, height: 250 }, transform: at(40, 40) });
    expect(segments).toHaveLength(vertices.length);
    expect(regions[0]?.loops.flat()).toHaveLength(segments.length);
  });

  it('manchas y ondas: arma el vector que se veía en la ventana', async () => {
    const { session: s, send } = await open(organicShapes);
    const points = [
      { x: 0, y: 0, out: { x: 10, y: 0 } },
      { x: 100, y: 0, in: { x: -10, y: 0 } },
      { x: 50, y: 'mal' },
    ];
    send({ shape: 'blob', width: 100, height: 80, points, color: '#ff0000' });
    const shape = node(s, top(s)[0]);
    expect(shape.fills).toMatchObject(solid(1, 0, 0));
    expect((shape.network as VectorNetwork).segments[0]).toMatchObject({
      tangentStart: { x: 10, y: 0 },
      tangentEnd: { x: -10, y: 0 },
    });
  });

  it('limpiar: redondea y quita lo elegido, sin tocar lo bloqueado', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const crooked = add(s, 'rectangle', {
      transform: at(1.4, 2.6),
      size: { width: 9.7, height: 10 },
    });
    const blank = add(s, 'text', { characters: '  ' });
    const hidden = add(s, 'rectangle', { visible: false });
    const locked = add(s, 'rectangle', { transform: at(0.5, 0.5), locked: true });
    const { send, toUi } = await open(cleanUp, s);
    expect(toUi.at(-1)).toEqual({ round: 1, empty: 1, hidden: 1 });
    send({ round: true, empty: true, hidden: false });
    expect(node(s, crooked)).toMatchObject({
      transform: at(1, 3),
      size: { width: 10, height: 10 },
    });
    expect([blank, hidden, locked].map((id) => s.doc.has(id))).toEqual([false, true, true]);
    expect(node(s, locked).transform).toEqual(at(0.5, 0.5));
    s.undo();
    expect(s.doc.has(blank)).toBe(true);
  });

  it('elegir parecidas: junta las que comparten el relleno o la letra', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const a = add(s, 'rectangle', { fills: solid(1, 0, 0) });
    const b = add(s, 'rectangle', { fills: solid(1, 0, 0), size: { width: 5, height: 5 } });
    const c = add(s, 'rectangle', { fills: solid(0) });
    const { send, notes } = await open(selectSimilar, s);
    send({ kind: 'fill' });
    expect(notes.at(-1)?.error).toBe(true);
    s.select([a]);
    send({ kind: 'fill' });
    expect(new Set(s.selection)).toEqual(new Set([a, b]));
    s.select([a]);
    send({ kind: 'size' });
    expect(new Set(s.selection)).toEqual(new Set([a, c]));
    send({ kind: 'text' });
    expect(notes.at(-1)).toEqual({ message: 'La capa elegida no es un texto', error: true });
  });

  it('renombrar capas: reemplaza, numera en orden y muestra antes cómo queda', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const low = add(s, 'rectangle', { name: 'Rect $& viejo', transform: at(0, 50) });
    const high = add(s, 'rectangle', { name: 'Rect uno' });
    s.select([low, high]);
    const { send, toUi } = await open(renameLayers, s);
    const change = { find: 'Rect', replace: 'Botón', template: '{nn} {nombre} {ancho}', from: 9 };
    send({ type: 'preview', ...change });
    expect(toUi.at(-1)).toEqual({
      total: 2,
      items: [
        { before: 'Rect uno', after: '09 Botón uno 100' },
        { before: 'Rect $& viejo', after: '10 Botón $& viejo 100' },
      ],
    });
    expect(node(s, high).name).toBe('Rect uno');
    send({ type: 'apply', ...change });
    expect([node(s, high).name, node(s, low).name]).toEqual([
      '09 Botón uno 100',
      '10 Botón $& viejo 100',
    ]);
  });

  it('repetir: en línea con desvanecido y en círculo alrededor de un centro', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const box = add(s, 'rectangle', { size: { width: 20, height: 20 } });
    s.select([box]);
    const { send } = await open(repeat, s);
    send({ mode: 'line', count: 3, dx: 30, dy: 5, spin: 0, fade: 50 });
    const [group] = top(s) as [NodeId];
    const row = deep(s, group);
    expect(row.map((n) => (n.transform as number[]).slice(4))).toEqual([
      [0, 0],
      [30, 5],
      [60, 10],
    ]);
    expect(row.map((n) => n.opacity)).toEqual([1, 0.75, 0.5]);
    s.undo();
    expect(top(s)).toEqual([box]);

    s.select([box]);
    const circle = await open(repeat, s);
    circle.send({ mode: 'circle', count: 4, radius: 100, fade: 0 });
    // Los centros quedan a 100 px del centro del círculo, que está abajo del original.
    const centers = s.doc.childrenOf(top(s)[0] as NodeId).map((id) => {
      const b = s.doc.worldBounds(id);
      return b ? [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] : [];
    });
    expect(centers).toEqual([
      [10, 10],
      [110, 110],
      [10, 210],
      [-90, 110],
    ]);
  });

  it('flechas: van de borde a borde, en el orden elegido', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const a = add(s, 'frame', { name: 'Inicio', size: { width: 100, height: 100 } });
    const b = add(s, 'frame', {
      name: 'Pago',
      size: { width: 100, height: 100 },
      transform: at(300, 0),
    });
    for (const [shape, order, from, to] of [
      ['line', [a, b], 100, 300],
      ['curve', [b, a], 300, 100],
      ['elbow', [a, b], 100, 300],
    ] as const) {
      s.select(order);
      const { send } = await open(flowArrows, s);
      send({ shape, weight: 2, color: '#000000' });
      const arrow = node(s, s.selection[0]);
      const { vertices, segments } = arrow.network as VectorNetwork;
      const x = (arrow.transform as number[])[4] as number;
      const first = segments[0];
      expect((vertices[first?.start ?? -1]?.x ?? 0) + x).toBeCloseTo(from);
      expect((vertices[first?.end ?? -1]?.x ?? 0) + x).toBeCloseTo(to);
      expect(arrow.name).toBe(order[0] === a ? 'Flecha a Pago' : 'Flecha a Inicio');
    }
  });

  it('revisar el diseño: cuenta colores y letras, y elige lo que no sigue un estilo', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const small = add(s, 'text', { characters: 'a', fills: solid(0), style: { fontSize: 10 } });
    add(s, 'text', { characters: 'b', fills: solid(0) });
    const { send, toUi } = await open(designReview, s);
    expect(toUi.at(-1)).toMatchObject({
      colors: [{ name: '#000000', count: 2 }],
      fonts: [{ count: 1 }, { count: 1 }],
      issues: [
        { name: 'color', count: 2 },
        { name: 'text', count: 2 },
        { name: 'small', count: 1 },
      ],
    });
    send({ key: 'issue:small' });
    expect(s.selection).toEqual([small]);
  });

  it('sombras suaves: cambia las sombras y deja los demás efectos', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const box = add(s, 'rectangle', {
      effects: [{ type: 'layer-blur', radius: 3 }, { type: 'drop-shadow' }],
    });
    s.select([box]);
    const { send } = await open(softShadows, s);
    send({
      layers: [
        { y: 2, blur: 4, alpha: 0.1 },
        { y: 8, blur: 16, alpha: 9 },
      ],
      color: '#ff0000',
    });
    const types = () => (node(s, box).effects as { type: string }[]).map((effect) => effect.type);
    expect(types()).toEqual(['drop-shadow', 'drop-shadow', 'layer-blur']);
    expect(node(s, box).effects).toMatchObject([
      { color: { r: 1, a: 0.1 } },
      { color: { a: 1 } },
      {},
    ]);
    send({ layers: [] });
    expect(types()).toEqual(['layer-blur']);
  });

  it('degradados: la dirección llega de borde a borde', async () => {
    const { session: s, send } = await open(gradients);
    const ends = () => {
      const [paint] = node(s, top(s)[0]).fills as [{ transform: number[] }];
      const [a, b, c, d, e, f] = paint.transform as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      return [0, 1].map((x) =>
        [a * x + c * 0.5 + e, b * x + d * 0.5 + f].map((v) => Math.round(v * 100) / 100),
      );
    };
    send({ colors: ['#000000', '#ffffff'], direction: 'down' });
    expect(ends()).toEqual([
      [0.5, 0],
      [0.5, 1],
    ]);
    // Lo que quedó elegido cambia: no se crea otro.
    send({ colors: ['#000000', '#ffffff'], direction: 'diagonal' });
    expect(ends()).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(top(s)).toHaveLength(1);
  });

  it('escala tipográfica: cada nivel multiplica al anterior', async () => {
    const { session: s, send } = await open(typeScale);
    send({ base: 16, ratio: '1.5' });
    const sizes = deep(s, top(s)[0] as NodeId).filter((n) => / px$/.test(n.characters));
    expect(sizes.map((n) => n.characters)).toEqual([
      '122 px',
      '81 px',
      '54 px',
      '36 px',
      '24 px',
      '16 px',
      '11 px',
    ]);
  });

  it('isométrico: inclina sin mover el centro y vuelve a plano', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const box = add(s, 'rectangle', { size: { width: 200, height: 100 }, transform: at(40, 60) });
    s.select([box]);
    const { send } = await open(isometric, s);
    send({ face: 'top' });
    const b = s.doc.worldBounds(box);
    expect(b && [b.x + b.width / 2, b.y + b.height / 2].map(Math.round)).toEqual([140, 110]);
    expect((node(s, box).transform as number[])[1]).toBeCloseTo(0.5);
    send({ face: 'flat' });
    (node(s, box).transform as number[]).forEach((v, i) => {
      expect(v).toBeCloseTo(at(40, 60)[i] as number);
    });
  });

  it('maqueta: usa una copia de la pantalla y la original queda igual', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const design = add(s, 'frame', { name: 'Mi pantalla', size: { width: 390, height: 844 } });
    add(s, 'text', { characters: 'Hola' }, design);
    for (const device of ['phone', 'tablet', 'laptop', 'browser']) {
      s.select([design]);
      const { send } = await open(deviceMockup, s);
      send({ device });
      const all = deep(s, s.selection[0] as NodeId);
      expect(all.filter((n) => n.name === 'Mi pantalla')).toHaveLength(1);
      expect(all.some((n) => n.characters === 'Hola')).toBe(true);
      expect(all.find((n) => n.name === 'Pantalla')?.size).toEqual({ width: 390, height: 844 });
    }
    expect(s.doc.parentOf(design)).toBe(s.currentPage);
    expect(node(s, design).transform).toEqual(at(0, 0));
  });

  it('wireframes: los bloques se suman abajo, en el mismo marco', async () => {
    const { session: s, send, notes } = await open(wireframes);
    for (const block of ['header', 'hero', 'cards', 'form', 'pricing', 'footer']) {
      send({ block, size: 'desktop' });
    }
    expect(notes).toEqual([]);
    expect(top(s)).toHaveLength(1);
    expect(s.doc.childrenOf(top(s)[0] as NodeId)).toHaveLength(6);
    send({ block: 'cards', size: 'phone' });
    expect(top(s)).toHaveLength(2);
  });

  it('patrones: cada dibujo es un solo vector, también en un marco enorme', async () => {
    for (const kind of ['dots', 'lines', 'grid', 'zigzag', 'cross']) {
      const s = Session.create({ idGenerator: sequentialIds('n') });
      const frame = add(s, 'frame', { size: { width: 6000, height: 4000 } });
      s.select([frame]);
      const { send, notes } = await open(patterns, s);
      send({ kind, step: 8, color: '#112233' });
      expect(notes, kind).toEqual([{ message: 'Patrón creado', error: false }]);
      expect(deep(s, frame).map((n) => n.name)).toEqual(['Patrón']);
    }
  });

  it('avatares, botones y confeti: crean lo que dicen, en un paso', async () => {
    const people = await open(avatars);
    people.send({ kind: 'faces', count: 24 });
    expect(people.session.doc.childrenOf(top(people.session)[0] as NodeId)).toHaveLength(24);
    people.session.undo();
    expect(top(people.session)).toHaveLength(0);
    const letters = await open(avatars);
    letters.send({ kind: 'letters', count: 3 });
    expect(deep(letters.session, top(letters.session)[0] as NodeId)).toHaveLength(6);

    const buttons = await open(buttonSet);
    buttons.send({ text: 'Pagar', shape: 'round', color: '#ffee00' });
    const texts = deep(buttons.session, top(buttons.session)[0] as NodeId);
    expect(texts.filter((n) => n.characters === 'Pagar')).toHaveLength(9);

    const party = await open(confetti);
    party.send({ palette: 'gold', count: 200 });
    const [frame] = top(party.session) as [NodeId];
    expect(deep(party.session, frame).filter((n) => n.name === 'Papelito')).toHaveLength(200);
  });

  it('modo oscuro: da vuelta la claridad en una copia y respeta los colores vivos', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const screen = add(s, 'frame', { name: 'Inicio', fills: solid(1) });
    add(s, 'text', { characters: 'Hola', fills: solid(0) }, screen);
    add(s, 'rectangle', { fills: solid(0.5, 0.1, 0.95) }, screen);
    add(
      s,
      'text',
      { characters: 'Pagar', fills: solid(1), size: { width: 20, height: 9 } },
      screen,
    );
    const before = JSON.stringify(deep(s, screen));
    s.select([screen]);
    const { send } = await open(darkMode, s);
    send({});
    const copy = s.selection[0] as NodeId;
    const colorOf = (n: Loose) => (n.fills as { color: { r: number; g: number } }[])[0]?.color;
    const [text, brand, onBrand] = deep(s, copy) as [Loose, Loose, Loose];
    expect(colorOf(onBrand)?.r).toBe(1);
    expect(node(s, copy).name).toBe('Inicio · oscuro');
    expect(colorOf(node(s, copy))?.r).toBeLessThan(0.1);
    expect(colorOf(text)?.r).toBeGreaterThan(0.9);
    expect(colorOf(brand)).toMatchObject({ r: 0.5, g: 0.1 });
    expect(JSON.stringify(deep(s, screen))).toBe(before);
  });

  it('medidas: ancho y alto de una capa, o la distancia entre dos', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const a = add(s, 'rectangle', { size: { width: 120, height: 40 } });
    const b = add(s, 'rectangle', { size: { width: 50, height: 40 }, transform: at(150, 0) });
    const labels = () => deep(s, s.selection[0] as NodeId).flatMap((n) => n.characters ?? []);
    const { send, notes } = await open(redlines, s);
    s.select([a]);
    send({ kind: 'distance', color: '#ff0000' });
    expect(notes.at(-1)?.error).toBe(true);
    send({ kind: 'size', color: '#ff0000' });
    expect(labels()).toEqual(['120', '40']);
    s.select([b, a]);
    send({ kind: 'distance', color: '#ff0000' });
    expect(labels()).toEqual(['30']);
  });

  it('cambiar letras: cambia solo la elegida, también en los tramos con otro estilo', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    const styleRuns = [{ start: 0, end: 2, style: { fontFamily: 'Lora' } }];
    const mixed = add(s, 'text', {
      characters: 'Hola',
      style: { fontFamily: 'Roboto' },
      styleRuns,
    });
    const other = add(s, 'text', { characters: 'Chau', style: { fontFamily: 'Poppins' } });
    const { send, toUi } = await open(replaceFonts, s);
    expect(toUi.at(-1)).toEqual({
      fonts: ['Roboto', 'Lora', 'Poppins'].map((name) => ({ name, total: 1 })),
    });
    send({ from: 'Lora', to: 'Inter' });
    expect(node(s, mixed)).toMatchObject({
      style: { fontFamily: 'Roboto' },
      styleRuns: [{ start: 0, end: 2, style: { fontFamily: 'Inter' } }],
    });
    expect(node(s, other)).toMatchObject({ style: { fontFamily: 'Poppins' } });
  });

  it('lo nuevo no tapa lo que ya está en la vista', async () => {
    const s = Session.create({ idGenerator: sequentialIds('n') });
    s.execute(updateNodes, {
      ids: [add(s, 'rectangle', { transform: at(1000, 500), size: { width: 800, height: 600 } })],
      props: { name: 'Fondo' },
    });
    const { send } = await open(qrCode, s);
    send({ text: 'hola', size: 200, color: '#000000' });
    expect(s.doc.worldBounds(s.selection[0] as NodeId)?.x).toBe(1880);
  });
});
