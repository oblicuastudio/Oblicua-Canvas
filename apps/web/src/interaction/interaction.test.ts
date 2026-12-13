import { createNode, type NodeId, Session, sequentialIds } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { Scene } from '@oblicua-canvas/renderer';
import { describe, expect, it } from 'vitest';
import type { ToolId } from '../tools';
import { Interaction, type InteractionHost, type PointerInfo } from './interaction';

/**
 * Documento de ejemplo: "Tarjeta" (marco en 100, 80, de 360 × 240) con un encabezado, un
 * texto y un grupo con tres íconos; afuera, una onda (vector) y una línea.
 */
function setup(zoom = 1) {
  const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('i') });
  const scene = Scene.fromDocument(session.doc);
  session.onChange((event) => scene.apply(session.doc, event.patches));
  let tool: ToolId = 'move';
  let changes = 0;
  const host: InteractionHost = {
    session,
    scene,
    zoom: () => zoom,
    view: () => ({ x: -1000, y: -1000, width: 3000, height: 3000 }),
    tool: () => tool,
    setTool: (next) => {
      tool = next;
    },
    label: (kind) =>
      ({
        frame: 'Marco',
        section: 'Sección',
        sticky: 'Nota',
        shapeWithText: 'Forma con texto',
        line: 'Línea',
        polygon: 'Polígono',
        star: 'Estrella',
        rectangle: 'Rectángulo',
        ellipse: 'Elipse',
        text: 'Texto',
      })[kind],
    defaultText: () => 'Texto',
    changed: () => {
      changes++;
    },
    // El nombre del marco ocupa 60 × 16 arriba de su esquina (100, 80).
    titleAt: (point) =>
      point.x >= 100 && point.x <= 160 && point.y >= 64 && point.y <= 78
        ? 'frame0000001'
        : undefined,
  };
  const interaction = new Interaction(host);
  const at = (x: number, y: number, mods: Partial<PointerInfo> = {}): PointerInfo => ({
    page: { x, y },
    shift: false,
    alt: false,
    mod: false,
    ...mods,
  });
  const click = (x: number, y: number, mods: Partial<PointerInfo> = {}) => {
    interaction.pointerDown(at(x, y, mods));
    interaction.pointerUp(at(x, y, mods));
  };
  const drag = (from: [number, number], to: [number, number], mods: Partial<PointerInfo> = {}) => {
    interaction.pointerDown(at(...from, mods));
    interaction.pointerMove(at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, mods));
    interaction.pointerMove(at(...to, mods));
    interaction.pointerUp(at(...to, mods));
  };
  return {
    session,
    scene,
    interaction,
    at,
    click,
    drag,
    useTool: (next: ToolId) => {
      tool = next;
    },
    tool: () => tool,
    changes: () => changes,
  };
}

const bounds = (session: Session, id: NodeId) => session.doc.worldBounds(id);

describe('seleccionar', () => {
  it('un clic elige el nodo de primer nivel; Ctrl/⌘+clic, el más profundo', () => {
    const { session, click } = setup();
    click(148, 224); // la elipse, dentro de un grupo dentro del marco
    expect(session.selection).toEqual(['frame0000001']);
    click(148, 224, { mod: true });
    expect(session.selection).toEqual(['ellipse00001']);
  });

  it('el doble clic entra un nivel por vez; adentro, un clic pasa entre hermanos', () => {
    const { session, click, interaction, at } = setup();
    click(148, 224);
    interaction.doubleClick(at(148, 224));
    expect(session.selection).toEqual(['group0000001']);
    interaction.doubleClick(at(148, 224));
    expect(session.selection).toEqual(['ellipse00001']);
    click(212, 224); // la estrella, hermana de la elipse
    expect(session.selection).toEqual(['star00000001']);
  });

  it('Mayús+clic suma y quita; un clic en el vacío deselecciona', () => {
    const { session, click } = setup();
    click(200, 380); // onda
    click(148, 224, { shift: true }); // un ícono: elige el marco que lo contiene
    expect(session.selection).toEqual(['vector000001', 'frame0000001']);
    click(148, 224, { shift: true });
    expect(session.selection).toEqual(['vector000001']);
    click(700, 700);
    expect(session.selection).toEqual([]);
  });

  it('un clic sobre uno de varios seleccionados deja solo ese', () => {
    const { session, click } = setup();
    session.select(['vector000001', 'frame0000001']);
    click(200, 200);
    expect(session.selection).toEqual(['frame0000001']);
  });

  it('el nombre de un marco lo elige; arrastrarlo lo mueve', () => {
    const { session, click, drag } = setup();
    click(120, 70);
    expect(session.selection).toEqual(['frame0000001']);
    click(700, 700);
    drag([120, 70], [140, 70]);
    expect(session.selection).toEqual(['frame0000001']);
    expect(bounds(session, 'frame0000001')?.x).toBe(120);
  });

  it('en el fondo de un marco con contenido, un clic deselecciona y arrastrar elige a sus hijos', () => {
    const { session, click, drag } = setup();
    session.select(['vector000001']);
    click(400, 280);
    expect(session.selection).toEqual([]);
    // Desde el fondo, un rectángulo que toca el encabezado y el grupo de íconos.
    drag([400, 280], [110, 140]);
    expect(session.selection).toEqual(['rect00000001', 'group0000001']);
    expect(bounds(session, 'frame0000001')?.x).toBe(100);
    // Ya elegido, el marco se arrastra desde su fondo; con Ctrl/⌘ se elige como siempre.
    session.select(['frame0000001']);
    drag([400, 280], [410, 280]);
    expect(bounds(session, 'frame0000001')?.x).toBe(110);
    click(700, 700);
    click(400, 280, { mod: true });
    expect(session.selection).toEqual(['frame0000001']);
  });

  it('el rectángulo de selección toma lo que toca en el nivel actual', () => {
    const { session, drag } = setup();
    drag([50, 330], [250, 420]);
    expect(session.selection).toEqual(['vector000001']);
    drag([50, 50], [700, 700]);
    expect(session.selection).toEqual(['frame0000001', 'vector000001', 'line00000001']);
  });

  it('con el teclado: hermanos con Tab, hijos con Enter y padre con Mayús+Enter', () => {
    const { session, interaction } = setup();
    interaction.selectSibling(1);
    expect(session.selection).toEqual(['line00000001']);
    interaction.selectSibling(1);
    expect(session.selection).toEqual(['vector000001']);
    interaction.selectSibling(-1);
    expect(session.selection).toEqual(['line00000001']);
    session.select(['frame0000001']);
    interaction.selectChildren();
    expect(session.selection).toEqual(['rect00000001', 'text00000001', 'group0000001']);
    interaction.selectParent();
    expect(session.selection).toEqual(['frame0000001']);
    session.select(['star00000001']);
    interaction.selectAll();
    expect(session.selection).toEqual(['ellipse00001', 'star00000001', 'poly00000001']);
  });
});

describe('editar texto', () => {
  it('el doble clic sobre un texto lo edita; Enter con un texto elegido, también', () => {
    const { session, interaction, at, click } = setup();
    const edits: [string, string][] = [];
    const host = (interaction as unknown as { host: Record<string, unknown> }).host;
    host.editText = (id: string, placement: { kind: string }) => edits.push([id, placement.kind]);
    // El título del encabezado, dentro del marco: el primer doble clic entra al marco.
    click(150, 110);
    interaction.doubleClick(at(150, 110));
    expect(edits).toEqual([['text00000001', 'point']]);
    session.select(['text00000001']);
    expect(interaction.editSelectedText()).toBe(true);
    expect(edits.at(-1)).toEqual(['text00000001', 'all']);
    session.select(['vector000001']);
    expect(interaction.editSelectedText()).toBe(false);
  });

  it('con edición, la herramienta Texto crea un texto vacío y lo edita', () => {
    const { session, interaction, useTool, click } = setup();
    const edits: string[] = [];
    const host = (interaction as unknown as { host: Record<string, unknown> }).host;
    host.editText = (id: string) => edits.push(id);
    useTool('text');
    click(600, 600);
    const [id] = edits;
    const node = id ? session.doc.get(id) : undefined;
    expect(node?.type === 'text' ? node.characters : undefined).toBe('');
  });
});

describe('mover', () => {
  it('arrastrar mueve en un solo paso del historial, a píxeles enteros', () => {
    const { session, drag } = setup();
    // Lejos de toda guía: solo se lleva a píxeles enteros (-80,4 → -80; 210,8 → 211).
    drag([200, 380], [19.6, 230.8]);
    expect(session.selection).toEqual(['vector000001']);
    expect(session.doc.require('vector000001')).toMatchObject({
      transform: [1, 0, 0, 1, -80, 211],
    });
    session.undo();
    expect(session.doc.require('vector000001')).toMatchObject({
      transform: [1, 0, 0, 1, 100, 360],
    });
  });

  it('se ajusta a los bordes de otros nodos y muestra guías', () => {
    const { session, interaction, at } = setup();
    // La onda (x = 100) se lleva cerca del borde derecho del marco (x = 460).
    interaction.pointerDown(at(200, 380));
    interaction.pointerMove(at(250, 380));
    interaction.pointerMove(at(558, 380));
    expect(interaction.view().guides.length).toBeGreaterThan(0);
    interaction.pointerUp(at(558, 380));
    expect(bounds(session, 'vector000001')?.x).toBe(460);
    expect(interaction.view().guides).toEqual([]);
  });

  it('muestra la distancia al vecino más cercano de cada lado', () => {
    const { interaction, at } = setup();
    // La onda (100..300 × 330..390, aprox.) se lleva abajo del marco (que termina en y = 320).
    interaction.pointerDown(at(200, 380));
    interaction.pointerMove(at(205, 385));
    const measures = interaction.view().measures;
    expect(measures.some((m) => m.from.y === 320 && m.distance > 0)).toBe(true);
    interaction.pointerUp(at(205, 385));
    expect(interaction.view().measures).toEqual([]);
  });

  it('con Mayús solo en un eje; con Alt, una copia', () => {
    const { session, drag } = setup();
    drag([200, 380], [260, 395], { shift: true });
    expect(bounds(session, 'vector000001')).toMatchObject({ x: 160, y: 360 });
    const before = session.doc.childrenOf('page00000001').length;
    drag([260, 380], [260, 480], { alt: true });
    expect(session.doc.childrenOf('page00000001')).toHaveLength(before + 1);
    expect(session.selection).not.toContain('vector000001');
    expect(bounds(session, 'vector000001')?.y).toBe(360);
  });

  it('con Alt duplica una capa chica (un texto) aunque las manijas estén cerca', () => {
    // A 50 % de zoom, una capa de 40 × 20 mide 20 × 10 px: las manijas tapaban el cuerpo.
    const { session, drag, click } = setup(0.5);
    const id = session.execute(createNode, {
      type: 'text',
      props: { name: 'Chico', transform: [1, 0, 0, 1, 600, 600], size: { width: 40, height: 20 } },
    });
    click(620, 610);
    expect(session.selection).toEqual([id]);
    const before = session.doc.childrenOf('page00000001').length;
    drag([612, 606], [700, 700], { alt: true });
    expect(session.doc.childrenOf('page00000001')).toHaveLength(before + 1);
    expect(bounds(session, id)).toMatchObject({ x: 600, y: 600, width: 40, height: 20 });
  });

  it('soltar sobre un marco lo mete adentro sin moverlo en pantalla; sacarlo lo devuelve', () => {
    const { session, drag } = setup();
    drag([200, 380], [300, 200]);
    expect(session.doc.parentOf('vector000001')).toBe('frame0000001');
    const inside = bounds(session, 'vector000001');
    expect(inside).toMatchObject({ x: 200, y: 180 });
    // La onda pasa por (100, 20) de su espacio: ahora, (300, 200) de la página.
    drag([300, 200], [300, 500]);
    expect(session.doc.parentOf('vector000001')).toBe('page00000001');
  });

  it('dentro de un grupo, mover no saca del grupo', () => {
    const { session, drag } = setup();
    session.select(['ellipse00001']);
    drag([148, 224], [148, 400]);
    expect(session.doc.parentOf('ellipse00001')).toBe('group0000001');
  });

  it('las flechas empujan; Esc en medio de un arrastre lo deshace', () => {
    const { session, interaction, at } = setup();
    expect(interaction.nudge(1, 0)).toBe(false);
    session.select(['vector000001']);
    expect(interaction.nudge(10, -1)).toBe(true);
    expect(bounds(session, 'vector000001')).toMatchObject({ x: 110, y: 359 });
    interaction.pointerDown(at(210, 379));
    interaction.pointerMove(at(310, 479));
    expect(interaction.busy).toBe(true);
    interaction.cancel();
    expect(bounds(session, 'vector000001')).toMatchObject({ x: 110, y: 359 });
    expect(session.gestureActive).toBe(false);
  });
});

describe('redimensionar y rotar', () => {
  it('la manija de la esquina cambia el tamaño; con Mayús, en proporción', () => {
    const { session, drag } = setup();
    session.select(['frame0000001']);
    drag([460, 320], [560, 340]);
    expect(session.doc.require('frame0000001')).toMatchObject({
      size: { width: 460, height: 260 },
    });
    session.undo();
    drag([460, 320], [640, 330], { shift: true });
    expect(session.doc.require('frame0000001')).toMatchObject({
      size: { width: 540, height: 360 },
    });
  });

  it('con Alt, desde el centro', () => {
    const { session, drag } = setup();
    session.select(['frame0000001']);
    drag([460, 200], [470, 200], { alt: true }); // manija derecha
    expect(bounds(session, 'frame0000001')).toEqual({ x: 90, y: 80, width: 380, height: 240 });
  });

  it('afuera de una esquina se rota; con Mayús, de a 15°', () => {
    const { session, drag } = setup();
    session.select(['frame0000001']);
    const center = { x: 280, y: 200 };
    // Desde afuera de la esquina inferior derecha, girando casi 90° en sentido horario.
    drag([470, 330], [center.x - 128, center.y + 190], { shift: true });
    const transform = session.doc.require('frame0000001');
    expect(
      'transform' in transform &&
        Math.round((Math.atan2(transform.transform[1], transform.transform[0]) * 180) / Math.PI),
    ).toBe(90);
  });
});

describe('crear', () => {
  it('arrastrando, con el tamaño del arrastre; luego vuelve a Mover', () => {
    const { session, drag, useTool, tool } = setup();
    useTool('rectangle');
    drag([600, 100], [680, 150]);
    const [created] = session.selection;
    expect(session.doc.require(created as NodeId)).toMatchObject({
      type: 'rectangle',
      name: 'Rectángulo 2',
      size: { width: 80, height: 50 },
    });
    expect(bounds(session, created as NodeId)).toMatchObject({ x: 600, y: 100 });
    expect(tool()).toBe('move');
    session.undo();
    expect(session.doc.has(created as NodeId)).toBe(false);
  });

  it('con Mayús, cuadrado; con Alt, desde el centro', () => {
    const { session, drag, useTool } = setup();
    useTool('ellipse');
    drag([600, 100], [640, 180], { shift: true, alt: true });
    const [created] = session.selection;
    expect(bounds(session, created as NodeId)).toEqual({ x: 520, y: 20, width: 160, height: 160 });
  });

  it('con un clic, el tamaño por defecto; dentro de un marco, queda adentro', () => {
    const { session, click, useTool } = setup();
    useTool('frame');
    click(300.4, 250.6);
    const [created] = session.selection;
    expect(session.doc.parentOf(created as NodeId)).toBe('frame0000001');
    expect(bounds(session, created as NodeId)).toEqual({ x: 300, y: 251, width: 200, height: 150 });
  });

  it('con el teclado, centrado en la vista', () => {
    const { session, interaction, useTool } = setup();
    useTool('text');
    const id = interaction.createAt({ x: 700, y: 700 });
    expect(bounds(session, id as NodeId)).toEqual({ x: 650, y: 688, width: 100, height: 24 });
    expect(interaction.createAt({ x: 0, y: 0 })).toBeUndefined();
  });
});

describe('lo que se dibuja', () => {
  it('pasar por encima marca el nodo; la selección muestra manijas y cursores', () => {
    const { session, interaction, at, changes } = setup();
    interaction.pointerMove(at(200, 380));
    expect(interaction.view().hover).toHaveLength(4);
    expect(changes()).toBeGreaterThan(0);
    interaction.leave();
    expect(interaction.view().hover).toBeUndefined();
    session.select(['frame0000001']);
    expect(interaction.view().handles).toHaveLength(8);
    interaction.pointerMove(at(460, 320));
    expect(interaction.view().cursor).toBe('nwse-resize');
    interaction.pointerMove(at(470, 330));
    expect(interaction.view().cursor).toContain('crosshair');
    session.select(['frame0000001', 'vector000001']);
    expect(interaction.view().frame).toHaveLength(4);
  });

  it('el rectángulo de selección se ve mientras se arrastra', () => {
    const { interaction, at } = setup();
    interaction.pointerDown(at(600, 600));
    interaction.pointerMove(at(650, 640));
    expect(interaction.view().marquee).toEqual({ x: 600, y: 600, width: 50, height: 40 });
    interaction.pointerUp(at(650, 640));
    expect(interaction.view().marquee).toBeUndefined();
  });
});

describe('guías de la página', () => {
  it('se crean desde una regla, se mueven y se borran al volver a la regla', () => {
    const { session, interaction, at, drag } = setup();
    const guides = () => {
      const page = session.doc.get('page00000001');
      return page?.type === 'page' ? page.guides : [];
    };
    interaction.startGuide('x', undefined, at(-900, 300));
    interaction.pointerMove(at(149.6, 300));
    interaction.pointerUp(at(150.2, 300));
    expect(guides()).toEqual([{ axis: 'x', offset: 150 }]);

    // Se toma la guía en el lienzo y se mueve; las formas se ajustan a ella.
    drag([150, 600], [180, 600]);
    expect(guides()).toEqual([{ axis: 'x', offset: 180 }]);
    drag([200, 380], [278, 380]);
    expect(session.doc.worldBounds('vector000001')?.x).toBe(180);

    // Soltada fuera de la vista: se borra. Deshacer la devuelve.
    drag([180, 600], [-2000, 600]);
    expect(guides()).toEqual([]);
    session.undo();
    expect(guides()).toEqual([{ axis: 'x', offset: 180 }]);
  });

  it('una guía nueva que vuelve a la regla no deja nada', () => {
    const { session, interaction, at } = setup();
    const before = session.toFile();
    interaction.startGuide('y', undefined, at(0, -2000));
    interaction.pointerMove(at(0, 300));
    interaction.pointerUp(at(0, -2000));
    expect(session.toFile()).toEqual(before);
    expect(session.history.canUndo).toBe(false);
  });
});
