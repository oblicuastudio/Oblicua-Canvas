/**
 * Plantilla "App de delivery" (Mordida): el flujo completo de un pedido en cuatro pantallas de
 * iPhone 17 Pro. Sirve para probar el editor con un diseño de producto real.
 */
import { createId } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { ellipse, file, frame, hex, rect, text } from './template-kit';

type Json = Record<string, unknown>;
type Rgb = ReturnType<typeof hex>;

const W = 402;
const H = 874;
const GAP = 80;

// Paleta de Mordida
const BRAND = hex('#ff4d2e');
const BRAND_DARK = hex('#d93a1e');
const BRAND_SOFT = hex('#ffe4dc');
const CREAM = hex('#fff7f1');
const INK = hex('#1b1410');
const MUTED = hex('#7a6c66');
const LINE = hex('#efe4dd');
const WHITE = hex('#ffffff');
const GREEN = hex('#1fb57a');
const GREEN_SOFT = hex('#dff6ec');
const YELLOW = hex('#ffc531');
const BROWN = hex('#c77b3a');
const MAP = hex('#eaf1e6');

const solid = (color: Rgb) => [{ type: 'solid', color }];

/** Trazo abierto por puntos (flechas, chevrones): un vector editable con la pluma. */
function polyline(
  name: string,
  x: number,
  y: number,
  points: readonly [number, number][],
  color: Rgb,
  weight = 2.5,
): Json {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    id: createId(),
    type: 'vector',
    name,
    transform: [1, 0, 0, 1, x, y],
    size: { width: Math.max(...xs), height: Math.max(...ys) },
    fills: [],
    strokes: solid(color),
    strokeWeight: weight,
    strokeCap: 'round',
    strokeJoin: 'round',
    network: {
      vertices: points.map(([px, py]) => ({ x: px, y: py })),
      segments: points.slice(1).map((_, i) => ({ start: i, end: i + 1 })),
      regions: [],
    },
  };
}

/** Flecha "volver" (←) dentro de un botón redondo de 44 px en (x, y). */
const backArrow = (x: number, y: number) =>
  polyline(
    'Flecha volver',
    x + 14,
    y + 15,
    [
      [7, 0],
      [0, 7],
      [7, 14],
      [0, 7],
      [16, 7],
    ],
    INK,
  );

/** Chevron (›) de 8 × 14. */
const chevron = (name: string, x: number, y: number, color = MUTED) =>
  polyline(
    name,
    x,
    y,
    [
      [0, 0],
      [6, 7],
      [0, 14],
    ],
    color,
    2,
  );

function star(x: number, y: number, size: number, color = YELLOW): Json {
  return {
    id: createId(),
    type: 'star',
    name: 'Estrella',
    transform: [1, 0, 0, 1, x, y],
    size: { width: size, height: size },
    fills: solid(color),
    pointCount: 5,
    innerRadius: 0.45,
  };
}

function line(name: string, x: number, y: number, width: number, color: Rgb, weight = 1): Json {
  return {
    id: createId(),
    type: 'line',
    name,
    transform: [1, 0, 0, 1, x, y],
    size: { width, height: 0 },
    strokes: solid(color),
    strokeWeight: weight,
    strokeCap: 'round',
  };
}

function shadowed(node: Json, alpha = 0.08): Json {
  return {
    ...node,
    effects: [
      {
        type: 'drop-shadow',
        color: { r: 0.11, g: 0.08, b: 0.06, a: alpha },
        offset: { x: 0, y: 8 },
        radius: 24,
        spread: 0,
      },
    ],
  };
}

/** Barra de estado del iPhone (hora, señal y batería). */
function statusBar(dark = false): Json[] {
  const color = dark ? WHITE : INK;
  return [
    text('9:41', 34, 18, 60, { size: 16, weight: 700, color }),
    rect('Señal 1', 300, 24, 3, 6, color, 1),
    rect('Señal 2', 305, 22, 3, 8, color, 1),
    rect('Señal 3', 310, 20, 3, 10, color, 1),
    rect('Señal 4', 315, 18, 3, 12, color, 1),
    rect('Batería', 330, 18, 26, 12, color, 4),
    rect('Batería punta', 357, 22, 2, 5, color, 1),
  ];
}

/** Un plato dibujado con formas (sin fotos, para que se pueda editar todo). */
function dish(
  x: number,
  y: number,
  size: number,
  kind: 'empanadas' | 'pizza' | 'burger' | 'sushi' | 'postre',
): Json[] {
  const r = size / 2;
  const plate = ellipse('Plato', x, y, size, WHITE);
  switch (kind) {
    case 'empanadas':
      return [
        plate,
        ellipse('Empanada', x + size * 0.16, y + size * 0.22, size * 0.42, BROWN),
        ellipse('Empanada 2', x + size * 0.44, y + size * 0.3, size * 0.4, hex('#d9914f')),
        ellipse('Empanada 3', x + size * 0.26, y + size * 0.5, size * 0.38, hex('#b86b2e')),
      ];
    case 'pizza':
      return [
        plate,
        ellipse('Masa', x + size * 0.1, y + size * 0.1, size * 0.8, hex('#f2b45a')),
        ellipse('Queso', x + size * 0.16, y + size * 0.16, size * 0.68, hex('#ffd97a')),
        ellipse('Tomate', x + size * 0.3, y + size * 0.28, size * 0.14, BRAND),
        ellipse('Tomate 2', x + size * 0.56, y + size * 0.4, size * 0.14, BRAND),
        ellipse('Albahaca', x + size * 0.36, y + size * 0.58, size * 0.12, GREEN),
      ];
    case 'burger':
      return [
        plate,
        rect(
          'Pan',
          x + size * 0.18,
          y + size * 0.22,
          size * 0.64,
          size * 0.22,
          hex('#e9a24c'),
          size * 0.11,
        ),
        rect(
          'Lechuga',
          x + size * 0.16,
          y + size * 0.44,
          size * 0.68,
          size * 0.08,
          GREEN,
          size * 0.04,
        ),
        rect(
          'Carne',
          x + size * 0.18,
          y + size * 0.52,
          size * 0.64,
          size * 0.12,
          hex('#6b3a22'),
          size * 0.06,
        ),
        rect(
          'Pan abajo',
          x + size * 0.2,
          y + size * 0.64,
          size * 0.6,
          size * 0.12,
          hex('#e9a24c'),
          size * 0.06,
        ),
      ];
    case 'sushi':
      return [
        plate,
        ellipse('Roll', x + size * 0.14, y + size * 0.3, size * 0.34, INK),
        ellipse('Arroz', x + size * 0.19, y + size * 0.35, size * 0.24, WHITE),
        ellipse('Salmón', x + size * 0.25, y + size * 0.41, size * 0.12, hex('#ff8a5c')),
        ellipse('Roll 2', x + size * 0.5, y + size * 0.36, size * 0.34, INK),
        ellipse('Arroz 2', x + size * 0.55, y + size * 0.41, size * 0.24, WHITE),
        ellipse('Palta', x + size * 0.61, y + size * 0.47, size * 0.12, GREEN),
      ];
    default:
      return [
        plate,
        rect(
          'Copa',
          x + r - size * 0.22,
          y + size * 0.2,
          size * 0.44,
          size * 0.5,
          hex('#f6c8d8'),
          size * 0.2,
        ),
        ellipse('Crema', x + r - size * 0.2, y + size * 0.14, size * 0.4, hex('#fff1f5')),
        ellipse('Frutilla', x + r - size * 0.07, y + size * 0.08, size * 0.14, BRAND),
      ];
  }
}

function tabBar(active: number): Json[] {
  const labels = ['Inicio', 'Buscar', 'Pedidos', 'Perfil'];
  const nodes: Json[] = [shadowed(rect('Barra de pestañas', 0, H - 92, W, 92, WHITE), 0.06)];
  labels.forEach((label, i) => {
    const cx = 50 + i * 100;
    const on = i === active;
    nodes.push(
      rect(`Ícono ${label}`, cx - 11, H - 76, 22, 22, on ? BRAND : hex('#cdbfb8'), 7),
      text(label, cx - 40, H - 48, 80, {
        size: 12,
        weight: on ? 700 : 500,
        color: on ? BRAND : MUTED,
        align: 'center',
      }),
    );
  });
  nodes.push(rect('Indicador de inicio', W / 2 - 67, H - 14, 134, 5, INK, 3));
  return nodes;
}

// ── 1. Inicio ───────────────────────────────────────────────────────────────────

function home(x: number): Json {
  const categories: [string, Rgb, Parameters<typeof dish>[3]][] = [
    ['Empanadas', hex('#ffe9d6'), 'empanadas'],
    ['Pizza', hex('#fff1cc'), 'pizza'],
    ['Burgers', BRAND_SOFT, 'burger'],
    ['Sushi', hex('#e3efff'), 'sushi'],
    ['Postres', hex('#ffe3ee'), 'postre'],
  ];
  const restaurant = (
    y: number,
    name: string,
    meta: string,
    rating: string,
    tint: Rgb,
    kind: Parameters<typeof dish>[3],
    badge?: string,
  ): Json[] => [
    shadowed(rect(`Tarjeta ${name}`, 20, y, W - 40, 232, WHITE, 24)),
    rect(`Portada ${name}`, 20, y, W - 40, 140, tint, 24),
    ...dish(W / 2 - 52, y + 18, 104, kind),
    ...(badge
      ? [
          rect(`Etiqueta ${name}`, 36, y + 14, 104, 28, INK, 14),
          text(badge, 36, y + 20, 104, { size: 12, weight: 700, color: WHITE, align: 'center' }),
        ]
      : []),
    rect(`Favorito ${name}`, W - 76, y + 14, 40, 40, WHITE, 20),
    ellipse(`Corazón ${name}`, W - 64, y + 26, 16, BRAND),
    text(name, 36, y + 154, 240, { size: 18, weight: 800 }),
    text(meta, 36, y + 182, 260, { size: 14, color: MUTED }),
    star(W - 104, y + 157, 16),
    text(rating, W - 86, y + 156, 50, { size: 15, weight: 700, align: 'right' }),
  ];
  return frame('1 · Inicio', x, 0, W, H, CREAM, [
    ...statusBar(),
    text('Entregar en', 20, 62, 200, { size: 13, weight: 600, color: MUTED }),
    text('Av. San Martín 1250', 20, 80, 260, { size: 19, weight: 800 }),
    polyline(
      'Flecha de dirección',
      226,
      92,
      [
        [0, 0],
        [5, 5],
        [10, 0],
      ],
      BRAND,
      2.5,
    ),
    shadowed(rect('Botón de notificaciones', W - 68, 64, 48, 48, WHITE, 16), 0.06),
    ellipse('Campana', W - 54, 78, 20, INK),
    ellipse('Aviso', W - 40, 72, 10, BRAND),
    shadowed(rect('Buscador', 20, 130, W - 40, 52, WHITE, 16), 0.05),
    ellipse('Lupa', 38, 147, 18, MUTED),
    text('Buscá platos o restaurantes', 66, 145, 260, { size: 15, color: MUTED }),
    ...categories.flatMap(([label, color, kind], i) => {
      const cx = 20 + i * 74;
      return [
        rect(`Categoría ${label}`, cx, 204, 64, 64, color, 20),
        ...dish(cx + 8, 212, 48, kind),
        text(label, cx - 8, 276, 80, { size: 12, weight: 600, align: 'center' }),
      ];
    }),
    {
      ...frame('Promo', 20, 312, W - 40, 132, BRAND, [
        ellipse('Promo brillo', W - 190, -40, 210, BRAND_DARK),
        ...dish(W - 172, 10, 112, 'empanadas'),
        text('2x1 en empanadas', 20, 18, 190, {
          size: 24,
          weight: 800,
          color: WHITE,
          family: 'Montserrat',
        }),
        text('Solo hoy, hasta las 23 h', 20, 78, 190, { size: 13, color: hex('#ffe1d8') }),
        rect('Botón de la promo', 20, 98, 96, 24, WHITE, 12),
        text('Pedir ya', 20, 102, 96, { size: 12, weight: 800, color: BRAND, align: 'center' }),
      ]),
      cornerRadius: 24,
    },
    text('Cerca tuyo', 20, 468, 200, { size: 20, weight: 800 }),
    text('Ver todo', W - 132, 472, 100, { size: 14, weight: 700, color: BRAND, align: 'right' }),
    chevron('Flecha ver todo', W - 28, 474, BRAND),
    ...restaurant(
      508,
      'La Empanadería',
      '20-30 min · Envío gratis',
      '4,8',
      hex('#ffe9d6'),
      'empanadas',
      'Envío gratis',
    ),
    ...tabBar(0),
  ]);
}

// ── 2. Restaurante ──────────────────────────────────────────────────────────────

function store(x: number): Json {
  const product = (
    y: number,
    name: string,
    detail: string,
    price: string,
    kind: Parameters<typeof dish>[3],
    tint: Rgb,
    count?: number,
  ): Json[] => [
    text(name, 20, y, 220, { size: 16, weight: 800 }),
    text(detail, 20, y + 24, 230, { size: 13, color: MUTED }),
    text(price, 20, y + 66, 120, { size: 16, weight: 800 }),
    rect(`Foto ${name}`, W - 128, y, 108, 96, tint, 18),
    ...dish(W - 116, y + 8, 84, kind),
    ...(count
      ? [
          rect(`Cantidad ${name}`, W - 112, y + 80, 76, 32, BRAND, 16),
          text(`${count} en el pedido`, W - 112, y + 87, 76, {
            size: 11,
            weight: 800,
            color: WHITE,
            align: 'center',
          }),
        ]
      : [
          shadowed(ellipse(`Agregar ${name}`, W - 54, y + 78, 32, WHITE), 0.12),
          rect(`Más ${name} H`, W - 45, y + 93, 14, 2, BRAND, 1),
          rect(`Más ${name} V`, W - 39, y + 87, 2, 14, BRAND, 1),
        ]),
    line(`Separador ${name}`, 20, y + 122, W - 40, LINE),
  ];
  return frame('2 · Restaurante', x, 0, W, H, WHITE, [
    rect('Portada', 0, 0, W, 260, hex('#ffd9bd')),
    ellipse('Brillo', -80, -60, 260, hex('#ffe9d6')),
    ...dish(W / 2 - 90, 56, 180, 'empanadas'),
    ...statusBar(),
    shadowed(ellipse('Volver', 20, 56, 44, WHITE), 0.1),
    backArrow(20, 56),
    shadowed(ellipse('Compartir', W - 64, 56, 44, WHITE), 0.1),
    ellipse('Compartir ícono', W - 50, 70, 16, INK),
    shadowed(rect('Datos del local', 20, 212, W - 40, 128, WHITE, 24), 0.1),
    text('La Empanadería', 40, 232, 260, { size: 22, weight: 800, family: 'Montserrat' }),
    text('Empanadas · Salteñas y al horno · 1,2 km', 40, 264, 320, { size: 13, color: MUTED }),
    star(40, 298, 16),
    text('4,8 (2.341)', 60, 296, 110, { size: 14, weight: 700 }),
    rect('Chip tiempo', 170, 292, 92, 28, CREAM, 14),
    text('20-30 min', 170, 298, 92, { size: 12, weight: 700, align: 'center' }),
    rect('Chip envío', 268, 292, 94, 28, GREEN_SOFT, 14),
    text('Envío gratis', 268, 298, 94, { size: 12, weight: 700, color: GREEN, align: 'center' }),
    text('Más pedidos', 20, 364, 120, { size: 15, weight: 800 }),
    rect('Pestaña activa', 20, 390, 92, 3, BRAND, 2),
    text('Empanadas', 140, 364, 100, { size: 15, weight: 600, color: MUTED }),
    text('Bebidas', 254, 364, 80, { size: 15, weight: 600, color: MUTED }),
    line('Línea de pestañas', 0, 394, W, LINE),
    ...product(
      414,
      'Docena de carne',
      'Cortada a cuchillo, al horno de barro.',
      '$ 9.600',
      'empanadas',
      hex('#ffe9d6'),
      1,
    ),
    ...product(
      552,
      'Humita',
      'Choclo, salsa blanca y un toque de albahaca.',
      '$ 950',
      'empanadas',
      hex('#fff1cc'),
      2,
    ),
    ...product(
      690,
      'Postre del día',
      'Flan casero con dulce de leche.',
      '$ 2.200',
      'postre',
      hex('#ffe3ee'),
    ),
    shadowed(rect('Barra del carrito', 20, H - 96, W - 40, 64, INK, 20), 0.25),
    rect('Contador', 36, H - 80, 32, 32, BRAND, 10),
    text('3', 36, H - 74, 32, { size: 15, weight: 800, color: WHITE, align: 'center' }),
    text('Ver carrito', 82, H - 74, 160, { size: 16, weight: 800, color: WHITE }),
    text('$ 12.400', W - 160, H - 74, 120, { size: 16, weight: 800, color: WHITE, align: 'right' }),
  ]);
}

// ── 3. Tu pedido ────────────────────────────────────────────────────────────────

function cart(x: number): Json {
  const item = (
    y: number,
    name: string,
    price: string,
    qty: number,
    kind: Parameters<typeof dish>[3],
    tint: Rgb,
  ): Json[] => [
    rect(`Foto ${name}`, 20, y, 72, 72, tint, 16),
    ...dish(28, y + 8, 56, kind),
    text(name, 108, y + 6, 160, { size: 16, weight: 800 }),
    text(price, 108, y + 32, 120, { size: 15, color: MUTED }),
    rect(`Cantidad ${name}`, W - 128, y + 20, 108, 36, CREAM, 18),
    text('−', W - 124, y + 26, 30, { size: 18, weight: 700, color: BRAND, align: 'center' }),
    text(String(qty), W - 90, y + 27, 40, { size: 16, weight: 800, align: 'center' }),
    text('+', W - 54, y + 26, 30, { size: 18, weight: 700, color: BRAND, align: 'center' }),
  ];
  const row = (y: number, label: string, value: string, strong = false): Json[] => [
    text(label, 20, y, 200, {
      size: strong ? 18 : 15,
      weight: strong ? 800 : 500,
      color: strong ? INK : MUTED,
    }),
    text(value, W - 180, y, 160, {
      size: strong ? 18 : 15,
      weight: strong ? 800 : 600,
      align: 'right',
      color: strong ? INK : MUTED,
    }),
  ];
  const card = (y: number, title: string, value: string, color: Rgb): Json[] => [
    rect(`Tarjeta ${title}`, 20, y, W - 40, 72, WHITE, 18),
    rect(`Ícono ${title}`, 36, y + 16, 40, 40, color, 12),
    ellipse(
      `Ícono ${title} centro`,
      48,
      y + 28,
      16,
      title === 'Entregar en' ? BRAND : hex('#3d6bff'),
    ),
    text(title, 92, y + 14, 220, { size: 13, color: MUTED }),
    text(value, 92, y + 34, 240, { size: 16, weight: 800 }),
    chevron(`Flecha ${title}`, W - 50, y + 29),
  ];
  return frame('3 · Tu pedido', x, 0, W, H, CREAM, [
    ...statusBar(),
    shadowed(ellipse('Volver', 20, 56, 44, WHITE), 0.08),
    backArrow(20, 56),
    text('Tu pedido', 20, 120, 300, { size: 30, weight: 800, family: 'Montserrat' }),
    text('La Empanadería', 20, 160, 300, { size: 15, color: MUTED }),
    ...item(204, 'Docena de carne', '$ 9.600', 1, 'empanadas', hex('#ffe9d6')),
    ...item(296, 'Humita', '$ 950', 2, 'empanadas', hex('#fff1cc')),
    line('Separador', 20, 392, W - 40, LINE),
    ...card(412, 'Entregar en', 'Av. San Martín 1250, 3º B', BRAND_SOFT),
    ...card(496, 'Pagar con', 'Visa terminada en 4821', hex('#e3efff')),
    ...row(596, 'Subtotal', '$ 11.500'),
    ...row(628, 'Envío', 'Gratis'),
    ...row(660, 'Propina para el repartidor', '$ 900'),
    line('Separador total', 20, 696, W - 40, LINE),
    ...row(712, 'Total', '$ 12.400', true),
    shadowed(rect('Botón confirmar', 20, H - 108, W - 40, 60, BRAND, 20), 0.2),
    text('Confirmar pedido', 20, H - 89, W - 40, {
      size: 17,
      weight: 800,
      color: WHITE,
      align: 'center',
    }),
    rect('Indicador de inicio', W / 2 - 67, H - 14, 134, 5, INK, 3),
  ]);
}

// ── 4. Seguimiento ──────────────────────────────────────────────────────────────

function tracking(x: number): Json {
  const step = (i: number, label: string, done: boolean, current = false): Json[] => {
    const cx = 40 + i * 104;
    return [
      ellipse(
        `Paso ${label}`,
        cx - (current ? 12 : 9),
        606 - (current ? 3 : 0),
        current ? 24 : 18,
        done || current ? GREEN : LINE,
      ),
      ...(current ? [ellipse(`Paso ${label} centro`, cx - 5, 610, 10, WHITE)] : []),
      text(label, cx - 50, 634, 100, {
        size: 12,
        weight: current ? 800 : 600,
        color: done || current ? INK : MUTED,
        align: 'center',
      }),
    ];
  };
  return frame('4 · Seguimiento', x, 0, W, H, MAP, [
    // Mapa: manzanas y calles
    ...[0, 1, 2, 3].flatMap((row) =>
      [0, 1, 2].map((col) =>
        rect(`Manzana ${row}-${col}`, 16 + col * 132, 40 + row * 130, 112, 110, hex('#dde8d6'), 14),
      ),
    ),
    rect('Plaza', 148, 300, 112, 110, hex('#c9e3bb'), 14),
    ellipse('Árbol', 170, 320, 30, hex('#9fd18a')),
    ellipse('Árbol 2', 214, 356, 26, hex('#9fd18a')),
    rect('Recorrido 1', 70, 152, 8, 280, BRAND, 4),
    rect('Recorrido 2', 70, 152, 200, 8, BRAND, 4),
    rect('Recorrido 3 (falta)', 262, 152, 8, 150, hex('#ff4d2e', 0.35), 4),
    shadowed(ellipse('Local', 52, 410, 44, WHITE), 0.15),
    ellipse('Local centro', 62, 420, 24, BRAND),
    shadowed(ellipse('Moto', 248, 132, 48, GREEN), 0.2),
    rect('Moto ícono', 262, 150, 20, 12, WHITE, 6),
    shadowed(ellipse('Casa', 246, 286, 40, INK), 0.2),
    ellipse('Casa centro', 258, 298, 16, WHITE),
    ...statusBar(),
    shadowed(ellipse('Volver', 20, 56, 44, WHITE), 0.1),
    backArrow(20, 56),
    // Hoja inferior
    shadowed(rect('Hoja', 0, 470, W, H - 470, WHITE, 32), 0.14),
    rect('Agarre', W / 2 - 20, 482, 40, 5, LINE, 3),
    text('Llega en 18 min', 24, 504, 300, { size: 28, weight: 800, family: 'Montserrat' }),
    text('Martín ya retiró tu pedido y va en camino.', 24, 546, 340, { size: 14, color: MUTED }),
    rect('Línea de pasos', 40, 605, 312, 4, LINE, 2),
    rect('Avance de pasos', 40, 605, 208, 4, GREEN, 2),
    ...step(0, 'Confirmado', true),
    ...step(1, 'Preparado', true),
    ...step(2, 'En camino', false, true),
    ...step(3, 'Entregado', false),
    rect('Repartidor', 20, 680, W - 40, 88, CREAM, 22),
    ellipse('Foto del repartidor', 36, 696, 56, hex('#ffd2a6')),
    ellipse('Cara', 52, 708, 24, hex('#b86b2e')),
    text('Martín', 106, 700, 160, { size: 17, weight: 800 }),
    star(106, 727, 14),
    text('4,9 · Moto · AB 123 CD', 124, 725, 200, { size: 13, color: MUTED }),
    rect('Botón mensaje', W - 132, 700, 48, 48, WHITE, 16),
    rect('Mensaje ícono', W - 118, 716, 20, 16, INK, 5),
    rect('Botón llamar', W - 76, 700, 48, 48, GREEN, 16),
    ellipse('Llamar ícono', W - 62, 714, 20, WHITE),
    rect('Botón ayuda', 20, 790, W - 40, 52, CREAM, 16),
    text('¿Necesitás ayuda con tu pedido?', 20, 806, W - 40, {
      size: 15,
      weight: 700,
      color: BRAND,
      align: 'center',
    }),
    rect('Indicador de inicio', W / 2 - 67, H - 14, 134, 5, INK, 3),
  ]);
}

/** Agrega una interacción de prototipo (clic → ir a otra pantalla) a la capa con ese nombre. */
function link(screen: Json, layer: string, destination: Json, direction = 'left'): void {
  const find = (nodes: Json[]): Json | undefined => {
    for (const child of nodes) {
      if (child.name === layer) return child;
      const inner = Array.isArray(child.children) ? find(child.children as Json[]) : undefined;
      if (inner) return inner;
    }
    return undefined;
  };
  const node = find(screen.children as Json[]);
  if (!node) throw new Error(`No está la capa "${layer}"`);
  node.interactions = [
    {
      trigger: 'click',
      action: {
        type: 'navigate',
        destination: destination.id,
        transition: {
          type: 'slide-in',
          direction: direction === 'left' ? 'right' : 'left',
          duration: 300,
          easing: 'ease-out',
        },
      },
    },
  ];
}

/**
 * El archivo: las cuatro pantallas en fila, en el orden del pedido, con el prototipo armado
 * (Presentar recorre el pedido entero).
 */
export function deliveryApp(): OblicuaFile {
  const screens = [home(0), store(W + GAP), cart((W + GAP) * 2), tracking((W + GAP) * 3)];
  const [inicio, local, pedido, seguimiento] = screens as [Json, Json, Json, Json];
  link(inicio, 'Botón de la promo', local);
  link(inicio, 'Tarjeta La Empanadería', local);
  link(local, 'Volver', inicio, 'back');
  link(local, 'Barra del carrito', pedido);
  link(pedido, 'Volver', local, 'back');
  link(pedido, 'Botón confirmar', seguimiento);
  link(seguimiento, 'Volver', inicio, 'back');
  const result = file('App de delivery', 'Pantallas', screens);
  const page = result.document.children[0];
  if (page) page.prototypeStart = inicio.id as string;
  return result;
}
