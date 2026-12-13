/**
 * Plantillas de pizarra de la comunidad (W6, ADR 0067): lluvia de ideas, retrospectiva,
 * diagrama de flujo, mapa mental, mapa de recorrido del usuario y planificación semanal.
 *
 * Se arman con los mismos comandos del editor (notas, formas, conectores, secciones y sellos),
 * así cada pieza sale con sus textos y sus reglas, y la página ya abre en el modo Pizarra.
 */
import {
  addConnectorLabel,
  type ConnectorLineType,
  type ConnectorSide,
  createConnector,
  createNode,
  createSection,
  createShapeWithText,
  createSticky,
  type NodeId,
  replaceText,
  Session,
  type ShapeFillName,
  type ShapeKind,
  type Stamp,
  type StickyColorName,
  updateNodes,
} from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { createStamp } from '@oblicua-canvas/vector';

const INK = { r: 0.11, g: 0.1, b: 0.14, a: 1 };
const MUTED = { r: 0.42, g: 0.39, b: 0.47, a: 1 };
/** El lienzo claro de la Pizarra (el de `WHITEBOARD_CANVAS`). */
const BOARD = { r: 0.965, g: 0.961, b: 0.973, a: 1 };

/** Armador de una pizarra: cada método es un comando del editor. */
class Board {
  readonly session: Session;

  constructor(name: string) {
    this.session = Session.create({ documentName: name, pageName: 'Pizarra' });
    this.session.execute(updateNodes, {
      ids: [this.session.currentPage],
      props: { mode: 'whiteboard', background: BOARD },
    });
  }

  /** Un título suelto, grande, para separar zonas. */
  title(characters: string, x: number, y: number, size = 48, color = INK): NodeId {
    return this.session.execute(createNode, {
      type: 'text',
      props: {
        name: characters,
        characters,
        transform: [1, 0, 0, 1, x, y],
        size: { width: 10, height: size * 1.25 },
        autoResize: 'width-and-height',
        fills: [{ type: 'solid', color }],
        style: { fontSize: size, fontWeight: size >= 32 ? 800 : 500 },
      },
      select: false,
    });
  }

  sticky(x: number, y: number, text: string, color: StickyColorName = 'yellow', width = 200) {
    return this.session.execute(createSticky, { x, y, text, color, width });
  }

  shape(
    x: number,
    y: number,
    text: string,
    shape: ShapeKind = 'square',
    fill: ShapeFillName = 'violet',
    width = 180,
    height = 100,
  ): NodeId {
    return this.session.execute(createShapeWithText, { x, y, text, shape, fill, width, height });
  }

  connect(
    from: NodeId,
    to: NodeId,
    options: {
      fromSide?: ConnectorSide;
      toSide?: ConnectorSide;
      lineType?: ConnectorLineType;
      label?: string;
      endCap?: 'arrow' | 'none';
    } = {},
  ): NodeId {
    const id = this.session.execute(createConnector, {
      start: { node: from, side: options.fromSide ?? 'auto', position: { x: 0, y: 0 } },
      end: { node: to, side: options.toSide ?? 'auto', position: { x: 0, y: 0 } },
      lineType: options.lineType ?? 'elbowed',
      endCap: options.endCap ?? 'arrow',
      select: false,
    });
    if (options.label) {
      const label = this.session.execute(addConnectorLabel, { id });
      this.session.execute(replaceText, { id: label, start: 0, end: 0, text: options.label });
    }
    return id;
  }

  /** Una sección blanca (sobre el lienzo claro, como en FigJam). */
  section(name: string, x: number, y: number, width: number, height: number): NodeId {
    const id = this.session.execute(createSection, { rect: { x, y, width, height }, name });
    this.session.execute(updateNodes, {
      ids: [id],
      props: { fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }] },
    });
    return id;
  }

  /** Un sello; sobre una nota o forma, queda pegado a ella (la sigue al moverla). */
  stamp(x: number, y: number, stamp: Stamp): NodeId {
    const doc = this.session.doc;
    const on = [...doc.ids()].reverse().find((id) => {
      const type = doc.typeOf(id);
      if (type !== 'sticky' && type !== 'shapeWithText') return false;
      const box = doc.worldBounds(id);
      return (
        box !== undefined &&
        x >= box.x - 24 &&
        x <= box.x + box.width + 24 &&
        y >= box.y - 24 &&
        y <= box.y + box.height + 24
      );
    });
    return this.session.execute(createStamp, { x, y, stamp, ...(on ? { on } : {}) });
  }

  file(): OblicuaFile {
    this.session.select([]);
    const file = this.session.toFile('Oblicua Canvas (plantilla)');
    this.session.dispose();
    return file;
  }
}

// ── Lluvia de ideas ─────────────────────────────────────────────────────────────

export function brainstorm(): OblicuaFile {
  const b = new Board('Lluvia de ideas');
  b.title('Lluvia de ideas', 0, -40, 56);
  b.title('Escribí sin filtro: una idea por nota. Después votamos con sellos.', 0, 40, 20, MUTED);
  b.sticky(0, 120, '¿Cómo hacemos que más gente vuelva a la app cada semana?', 'violet', 460);
  const ideas: [string, StickyColorName][] = [
    ['Recordatorios según lo que pidió antes', 'yellow'],
    ['Programa de puntos', 'yellow'],
    ['Recetas cortas para la semana', 'green'],
    ['Promos en el barrio', 'green'],
    ['Pedir de nuevo con un toque', 'pink'],
    ['Notas de voz para el pedido', 'pink'],
    ['Combos para compartir', 'blue'],
    ['Seguimiento en vivo más claro', 'blue'],
  ];
  ideas.forEach(([text, color], index) => {
    b.sticky(30 + (index % 4) * 230, 470 + Math.floor(index / 4) * 250, text, color);
  });
  b.section('Ideas', 0, 420, 960, 540);
  b.stamp(205, 480, 'like');
  b.stamp(895, 730, 'fire');
  b.sticky(1050, 470, 'Pedir de nuevo con un toque', 'pink');
  b.section('Las más votadas', 1020, 420, 500, 540);
  b.sticky(1640, 470, 'Probar con 50 personas', 'orange');
  b.sticky(1640, 720, 'Medir en dos semanas', 'orange');
  b.section('Próximos pasos', 1610, 420, 270, 540);
  return b.file();
}

// ── Retrospectiva ───────────────────────────────────────────────────────────────

export function retrospective(): OblicuaFile {
  const b = new Board('Retrospectiva');
  b.title('Retrospectiva del sprint', 0, -40, 56);
  b.title('15 minutos para escribir, 30 para hablar, 15 para decidir.', 0, 40, 20, MUTED);
  const columns: [string, StickyColorName, string[]][] = [
    ['Qué salió bien', 'green', ['Lanzamos a tiempo', 'Buenas revisiones de diseño']],
    ['Qué mejorar', 'pink', ['Muchas reuniones', 'Pruebas al final']],
    ['Qué aprendimos', 'yellow', ['Probar antes con usuarios', 'Escribir criterios claros']],
    ['Acciones', 'blue', ['Revisión de pruebas los jueves — Lu', 'Una sola reunión diaria']],
  ];
  columns.forEach(([name, color, notes], column) => {
    const x = column * 300;
    notes.forEach((text, row) => {
      b.sticky(x + 25, 170 + row * 260, text, color, 220);
    });
    b.section(name, x, 120, 270, 820);
  });
  b.stamp(225, 180, 'heart');
  b.stamp(525, 180, 'question');
  return b.file();
}

// ── Diagrama de flujo ───────────────────────────────────────────────────────────

export function flowchart(): OblicuaFile {
  const b = new Board('Diagrama de flujo');
  b.title('Diagrama de flujo', 0, -60, 56);
  b.title('Cómo se atiende un pedido. Usá el "+" de cada forma para seguir.', 0, 20, 20, MUTED);
  const start = b.shape(0, 140, 'Llega un pedido', 'ellipse', 'green', 200, 90);
  const check = b.shape(320, 120, '¿Hay stock?', 'diamond', 'yellow', 180, 130);
  const prepare = b.shape(620, 140, 'Preparar el pedido', 'square', 'violet', 200, 90);
  const send = b.shape(920, 140, 'Enviar', 'parallelogram', 'blue', 200, 90);
  const end = b.shape(1220, 140, 'Entregado', 'ellipse', 'green', 200, 90);
  const notify = b.shape(310, 360, 'Avisar y ofrecer otra cosa', 'square', 'pink', 200, 100);
  const data = b.shape(620, 360, 'Registro de pedidos', 'cylinder', 'gray', 200, 110);
  b.connect(start, check);
  b.connect(check, prepare, { label: 'Sí' });
  b.connect(prepare, send);
  b.connect(send, end);
  b.connect(check, notify, { fromSide: 'bottom', toSide: 'top', label: 'No' });
  b.connect(notify, data, { endCap: 'arrow' });
  b.connect(prepare, data, { fromSide: 'bottom', toSide: 'top' });
  return b.file();
}

// ── Mapa mental ─────────────────────────────────────────────────────────────────

export function mindMap(): OblicuaFile {
  const b = new Board('Mapa mental');
  b.title('Mapa mental', 0, -60, 56);
  const center = b.shape(560, 340, 'Lanzamiento\nde la app', 'ellipse', 'violet', 240, 140);
  const branches: [string, number, number, ShapeFillName, ConnectorSide, string[]][] = [
    ['Producto', 120, 120, 'blue', 'right', ['Lista de funciones', 'Pruebas con usuarios']],
    ['Marketing', 1040, 120, 'pink', 'left', ['Video de lanzamiento', 'Redes y prensa']],
    ['Ventas', 120, 600, 'yellow', 'right', ['Precios', 'Primeros clientes']],
    ['Soporte', 1040, 600, 'green', 'left', ['Preguntas frecuentes', 'Chat de ayuda']],
  ];
  for (const [name, x, y, fill, side, notes] of branches) {
    const branch = b.shape(x, y, name, 'square', fill, 180, 80);
    b.connect(center, branch, { toSide: side, lineType: 'curved', endCap: 'none' });
    const outward = side === 'right' ? -1 : 1;
    notes.forEach((text, index) => {
      const nx = x + (outward < 0 ? -240 : 220);
      const note = b.sticky(nx, y - 70 + index * 130, text, 'yellow', 200);
      b.connect(branch, note, {
        fromSide: side === 'right' ? 'left' : 'right',
        lineType: 'curved',
        endCap: 'none',
      });
    });
  }
  return b.file();
}

// ── Mapa de recorrido del usuario ───────────────────────────────────────────────

export function journeyMap(): OblicuaFile {
  const b = new Board('Mapa de recorrido del usuario');
  b.title('Mapa de recorrido del usuario', 0, -60, 56);
  b.title('Persona: Lucía, 29 años, pide comida dos veces por semana.', 0, 20, 20, MUTED);
  const stages = ['Descubre', 'Compara', 'Pide', 'Espera', 'Recomienda'];
  const rows: [string, StickyColorName, string[]][] = [
    [
      'Qué hace',
      'blue',
      [
        'Ve una promo en redes',
        'Mira precios y opiniones',
        'Arma el pedido',
        'Sigue el envío',
        'Comparte con amigos',
      ],
    ],
    [
      'Qué piensa',
      'yellow',
      [
        '¿Será confiable?',
        '¿Cuánto sale el envío?',
        'Que sea rápido',
        '¿Cuánto falta?',
        'Volvería a pedir',
      ],
    ],
    [
      'Oportunidades',
      'green',
      [
        'Mostrar reseñas',
        'Envío claro desde el inicio',
        'Pedir de nuevo en un toque',
        'Avisos en cada paso',
        'Código para invitar',
      ],
    ],
  ];
  const emotions: Stamp[] = ['question', 'idea', 'like', 'cross', 'heart'];
  stages.forEach((stage, column) => {
    b.shape(200 + column * 240, 120, stage, 'arrow', 'violet', 220, 80);
  });
  rows.forEach(([name, color, notes], row) => {
    const y = 240 + row * 250;
    b.title(name, 0, y + 80, 22);
    notes.forEach((text, column) => {
      b.sticky(210 + column * 240, y, text, color, 200);
    });
  });
  b.title('Cómo se siente', 0, 1000, 22);
  emotions.forEach((stamp, column) => {
    b.stamp(310 + column * 240, 1012, stamp);
  });
  return b.file();
}

// ── Planificación semanal ───────────────────────────────────────────────────────

export function weeklyPlan(): OblicuaFile {
  const b = new Board('Planificación semanal');
  b.title('Planificación semanal', 0, -60, 56);
  b.sticky(0, 30, 'Objetivo de la semana: lanzar la versión de prueba', 'violet', 520);
  const days: [string, string[]][] = [
    ['Lunes', ['Revisar pendientes', 'Diseño de la portada']],
    ['Martes', ['Pruebas con 5 personas']],
    ['Miércoles', ['Ajustes del diseño', 'Reunión con desarrollo']],
    ['Jueves', ['Preparar la versión de prueba']],
    ['Viernes', ['Lanzar', 'Retro del equipo']],
  ];
  days.forEach(([day, tasks], column) => {
    const x = column * 260;
    tasks.forEach((text, row) => {
      b.sticky(x + 20, 360 + row * 230, text, row === 0 ? 'yellow' : 'orange', 200);
    });
    b.section(day, x, 310, 240, 520);
  });
  b.stamp(1260, 380, 'party');
  return b.file();
}
