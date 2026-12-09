/**
 * Documentos de prueba para los snapshots de render. Cada caso ejercita una capacidad del
 * renderer; los PNG de referencia están en `__snapshots__/`.
 */
import type { Rect } from '@oblicua-canvas/core';
import { FORMAT_VERSION, OblicuaFile, type SceneNodeType } from '@oblicua-canvas/format';

export interface RenderCase {
  name: string;
  description: string;
  file: OblicuaFile;
  rect: Rect;
  scale?: number;
}

type Matrix = [number, number, number, number, number, number];

const solid = (r: number, g: number, b: number, a = 1) => ({
  type: 'solid' as const,
  color: { r, g, b, a },
});
const at = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const rotatedAt = (x: number, y: number, degrees: number): Matrix => {
  const r = (degrees * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), x, y];
};
/** Rotación del gradiente alrededor del centro del espacio normalizado. */
const aroundCenter = (degrees: number): Matrix => {
  const r = (degrees * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [cos, sin, -sin, cos, 0.5 - 0.5 * cos + 0.5 * sin, 0.5 - 0.5 * sin - 0.5 * cos];
};

const RED = solid(1, 0.1, 0.29);
const BLUE = solid(0.24, 0.42, 1);
const YELLOW = solid(1, 0.9, 0);
const GREEN = solid(0.24, 1, 0.42);
const VIOLET = solid(0.55, 0.17, 0.96);
const INK = solid(0.1, 0.09, 0.13);
const WHITE = { r: 1, g: 1, b: 1 };
const STOPS = [
  { position: 0, color: { r: 1, g: 0.1, b: 0.29 } },
  { position: 0.5, color: { r: 1, g: 0.9, b: 0 } },
  { position: 1, color: { r: 0.24, g: 0.42, b: 1 } },
];

let counter = 0;
const id = (prefix: string) => `${prefix}${(++counter).toString().padStart(4, '0')}`;

/** Nodo sin id: `OblicuaFile.parse` valida el resto al armar el archivo. */
interface NodeSpec {
  type: SceneNodeType;
  children?: NodeSpec[];
  [key: string]: unknown;
}

/** Asigna ids a todo el árbol (los casos se escriben sin ids). */
function withIds(node: NodeSpec): Record<string, unknown> {
  const children = node.children?.map(withIds);
  return { ...node, id: id(node.type), ...(children ? { children } : {}) };
}

function file(children: NodeSpec[], background = WHITE): OblicuaFile {
  return OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    document: {
      id: id('doc'),
      type: 'document',
      children: [
        {
          id: id('page'),
          type: 'page',
          background,
          children: children.map(withIds),
        },
      ],
    },
  });
}

const box = { x: 0, y: 0, width: 480, height: 320 };

export const CASES: RenderCase[] = [
  {
    name: 'formas',
    description: 'Rectángulos con radios, elipse, polígonos, estrellas y línea',
    rect: box,
    file: file([
      { type: 'rectangle', transform: at(20, 20), size: { width: 120, height: 80 }, fills: [RED] },
      {
        type: 'rectangle',
        transform: at(170, 20),
        size: { width: 120, height: 80 },
        cornerRadius: [0, 20, 40, 8],
        fills: [BLUE],
      },
      {
        type: 'rectangle',
        transform: at(320, 20),
        size: { width: 120, height: 80 },
        cornerRadius: 100,
        fills: [VIOLET],
      },
      { type: 'ellipse', transform: at(20, 130), size: { width: 120, height: 70 }, fills: [GREEN] },
      {
        type: 'polygon',
        transform: at(170, 130),
        size: { width: 80, height: 70 },
        fills: [YELLOW],
      },
      {
        type: 'polygon',
        transform: at(270, 130),
        size: { width: 80, height: 80 },
        pointCount: 6,
        cornerRadius: 10,
        fills: [BLUE],
      },
      { type: 'star', transform: at(370, 130), size: { width: 80, height: 80 }, fills: [RED] },
      {
        type: 'star',
        transform: at(20, 220),
        size: { width: 80, height: 80 },
        pointCount: 8,
        innerRadius: 0.6,
        cornerRadius: 4,
        fills: [VIOLET],
      },
      {
        type: 'line',
        transform: at(130, 260),
        size: { width: 300, height: 0 },
        strokes: [INK],
        strokeWeight: 4,
      },
    ]),
  },
  {
    name: 'gradientes',
    description: 'Lineal, radial, angular y diamante; rotado; paradas desordenadas; opacidad',
    rect: box,
    file: file([
      {
        type: 'rectangle',
        transform: at(20, 20),
        size: { width: 200, height: 80 },
        fills: [{ type: 'linear-gradient', stops: STOPS }],
      },
      {
        type: 'rectangle',
        transform: at(260, 20),
        size: { width: 200, height: 80 },
        fills: [{ type: 'linear-gradient', stops: STOPS, transform: aroundCenter(90) }],
      },
      {
        type: 'ellipse',
        transform: at(20, 120),
        size: { width: 120, height: 120 },
        fills: [{ type: 'radial-gradient', stops: STOPS }],
      },
      {
        type: 'rectangle',
        transform: at(170, 120),
        size: { width: 120, height: 120 },
        fills: [{ type: 'angular-gradient', stops: STOPS }],
      },
      {
        type: 'rectangle',
        transform: at(320, 120),
        size: { width: 140, height: 120 },
        fills: [{ type: 'diamond-gradient', stops: STOPS }],
      },
      {
        type: 'rectangle',
        transform: at(20, 260),
        size: { width: 440, height: 40 },
        fills: [
          RED,
          {
            type: 'linear-gradient',
            stops: [
              { position: 1, color: { r: 0, g: 0, b: 0, a: 0 } },
              { position: 0, color: { r: 0, g: 0, b: 0 } },
            ],
            opacity: 0.6,
          },
        ],
      },
    ]),
  },
  {
    name: 'trazos',
    description: 'Alineación, guiones, extremos, uniones y límite de inglete',
    rect: box,
    file: file([
      ...(['inside', 'center', 'outside'] as const).map((strokeAlign, i) => ({
        type: 'rectangle' as const,
        transform: at(30 + i * 110, 30),
        size: { width: 80, height: 60 },
        fills: [YELLOW],
        strokes: [solid(0.24, 0.42, 1, 0.6)],
        strokeWeight: 12,
        strokeAlign,
        cornerRadius: 10,
      })),
      {
        type: 'ellipse',
        transform: at(360, 30),
        size: { width: 90, height: 60 },
        fills: [GREEN],
        strokes: [VIOLET],
        strokeWeight: 8,
        strokeAlign: 'outside',
      },
      {
        type: 'rectangle',
        transform: at(30, 130),
        size: { width: 140, height: 70 },
        strokes: [INK],
        strokeWeight: 3,
        strokeDashes: [12, 6, 2, 6],
      },
      ...(['none', 'round', 'square'] as const).map((strokeCap, i) => ({
        type: 'line' as const,
        transform: at(220, 140 + i * 25),
        size: { width: 220, height: 0 },
        strokes: [RED],
        strokeWeight: 12,
        strokeCap,
      })),
      ...(['miter', 'round', 'bevel'] as const).map((strokeJoin, i) => ({
        type: 'star' as const,
        transform: at(30 + i * 100, 220),
        size: { width: 80, height: 80 },
        strokes: [BLUE],
        strokeWeight: 6,
        strokeJoin,
      })),
      {
        type: 'star',
        transform: at(330, 220),
        size: { width: 80, height: 80 },
        strokes: [BLUE],
        strokeWeight: 6,
        strokeMiterLimit: 1,
      },
    ]),
  },
  {
    name: 'opacidad-y-fusion',
    description: 'Opacidad de nodo y de grupo, fusión de nodo y de pintura, paso directo',
    rect: box,
    file: file([
      {
        type: 'rectangle',
        transform: at(0, 0),
        size: { width: 480, height: 160 },
        fills: [
          {
            type: 'linear-gradient',
            stops: [
              { position: 0, color: { r: 0.1, g: 0.8, b: 1 } },
              { position: 1, color: { r: 1, g: 0.5, b: 0 } },
            ],
          },
        ],
      },
      // Relleno y trazo con opacidad del nodo: una capa, el trazo no se suma al relleno.
      {
        type: 'rectangle',
        transform: at(20, 20),
        size: { width: 100, height: 100 },
        opacity: 0.5,
        fills: [RED],
        strokes: [INK],
        strokeWeight: 16,
      },
      ...(['multiply', 'screen', 'difference'] as const).map((blendMode, i) => ({
        type: 'ellipse' as const,
        transform: at(150 + i * 105, 20),
        size: { width: 100, height: 100 },
        blendMode,
        fills: [VIOLET],
      })),
      // Fusión en la pintura, no en el nodo.
      {
        type: 'rectangle',
        transform: at(20, 180),
        size: { width: 100, height: 120 },
        fills: [solid(0.24, 0.42, 1)],
      },
      {
        type: 'rectangle',
        transform: at(60, 200),
        size: { width: 100, height: 80 },
        fills: [{ ...YELLOW, blendMode: 'multiply' as const }],
      },
      // Grupo con opacidad: sus hijos se superponen sin transparentarse entre sí.
      {
        type: 'group',
        transform: at(200, 180),
        opacity: 0.5,
        children: [
          { type: 'rectangle', size: { width: 90, height: 90 }, fills: [RED] },
          {
            type: 'rectangle',
            transform: at(40, 30),
            size: { width: 90, height: 90 },
            fills: [BLUE],
          },
        ],
      },
      // Grupo de paso directo: el hijo con multiplicar se fusiona con lo de abajo.
      {
        type: 'rectangle',
        transform: at(360, 180),
        size: { width: 100, height: 120 },
        fills: [GREEN],
      },
      {
        type: 'group',
        transform: at(340, 220),
        blendMode: 'pass-through',
        children: [
          {
            type: 'rectangle',
            size: { width: 120, height: 50 },
            blendMode: 'multiply',
            fills: [VIOLET],
          },
        ],
      },
    ]),
  },
  {
    name: 'recorte',
    description: 'Marcos que recortan (con radios y anidados) y que no recortan',
    rect: box,
    file: file(
      [
        {
          type: 'frame',
          transform: at(20, 20),
          size: { width: 180, height: 130 },
          cornerRadius: 24,
          fills: [{ type: 'solid', color: WHITE }],
          strokes: [VIOLET],
          strokeWeight: 6,
          children: [
            {
              type: 'ellipse',
              transform: at(90, 50),
              size: { width: 160, height: 160 },
              fills: [RED],
            },
            {
              type: 'frame',
              transform: at(-20, 70),
              size: { width: 100, height: 40 },
              fills: [BLUE],
              children: [
                {
                  type: 'rectangle',
                  transform: at(60, -30),
                  size: { width: 80, height: 80 },
                  fills: [YELLOW],
                },
              ],
            },
          ],
        },
        {
          type: 'frame',
          transform: at(260, 20),
          size: { width: 180, height: 130 },
          clipsContent: false,
          fills: [{ type: 'solid', color: WHITE }],
          children: [
            {
              type: 'ellipse',
              transform: at(90, 50),
              size: { width: 160, height: 160 },
              fills: [RED],
            },
          ],
        },
      ],
      { r: 0.86, g: 0.86, b: 0.9 },
    ),
  },
  {
    name: 'transformaciones',
    description: 'Rotación, escala, sesgo, espejo y grupos anidados rotados',
    rect: box,
    file: file([
      {
        type: 'rectangle',
        transform: rotatedAt(80, 20, 30),
        size: { width: 100, height: 60 },
        fills: [RED],
      },
      {
        type: 'ellipse',
        transform: [2, 0, 0, 0.5, 200, 30],
        size: { width: 60, height: 120 },
        fills: [BLUE],
      },
      {
        type: 'rectangle',
        transform: [1, 0, 0.6, 1, 340, 20],
        size: { width: 80, height: 80 },
        fills: [GREEN],
      },
      {
        type: 'star',
        transform: [-1, 0, 0, 1, 140, 160],
        size: { width: 100, height: 100 },
        fills: [
          {
            type: 'linear-gradient',
            stops: STOPS,
          },
        ],
      },
      {
        type: 'group',
        transform: rotatedAt(300, 160, 20),
        children: [
          { type: 'rectangle', size: { width: 80, height: 40 }, fills: [VIOLET] },
          {
            type: 'group',
            transform: rotatedAt(80, 40, 45),
            children: [{ type: 'rectangle', size: { width: 60, height: 30 }, fills: [YELLOW] }],
          },
        ],
      },
    ]),
  },
  {
    name: 'vectores',
    description: 'Trazo abierto con curvas y región con agujero (par-impar)',
    rect: box,
    file: file([
      {
        type: 'vector',
        transform: at(20, 40),
        size: { width: 440, height: 80 },
        strokes: [VIOLET],
        strokeWeight: 6,
        strokeCap: 'round',
        network: {
          vertices: [
            { x: 0, y: 40 },
            { x: 110, y: 40 },
            { x: 220, y: 40 },
            { x: 330, y: 40 },
            { x: 440, y: 40 },
          ],
          segments: [0, 1, 2, 3].map((i) => ({
            start: i,
            end: i + 1,
            tangentStart: { x: 40, y: i % 2 === 0 ? -60 : 60 },
            tangentEnd: { x: -40, y: i % 2 === 0 ? -60 : 60 },
          })),
        },
      },
      {
        type: 'vector',
        transform: at(140, 150),
        size: { width: 200, height: 150 },
        fills: [BLUE],
        strokes: [INK],
        strokeWeight: 6,
        strokeAlign: 'inside',
        network: {
          vertices: [
            { x: 0, y: 0 },
            { x: 200, y: 0 },
            { x: 200, y: 150 },
            { x: 0, y: 150 },
            { x: 60, y: 40 },
            { x: 140, y: 40 },
            { x: 100, y: 110 },
          ],
          segments: [
            { start: 0, end: 1 },
            { start: 1, end: 2 },
            { start: 2, end: 3 },
            { start: 3, end: 0 },
            { start: 4, end: 5 },
            { start: 5, end: 6 },
            { start: 6, end: 4 },
          ],
          regions: [
            {
              windingRule: 'evenodd',
              loops: [
                [0, 1, 2, 3],
                [4, 5, 6],
              ],
            },
          ],
        },
      },
    ]),
  },
  {
    name: 'texto-y-visibilidad',
    description: 'Texto de varias líneas y centrado; nodos y pinturas ocultos; opacidad 0',
    rect: box,
    file: file([
      {
        type: 'text',
        transform: at(20, 20),
        size: { width: 260, height: 100 },
        fills: [INK],
        characters: 'Hola, Oblicua Canvas\nUn texto de varias líneas\nfin',
        style: { fontSize: 20 },
      },
      {
        type: 'text',
        transform: at(20, 150),
        size: { width: 260, height: 60 },
        fills: [RED],
        characters: 'Centrado\ncorto',
        style: { fontSize: 24, textAlign: 'center' },
      },
      {
        type: 'rectangle',
        transform: at(320, 20),
        size: { width: 120, height: 80 },
        visible: false,
        fills: [RED],
      },
      {
        type: 'rectangle',
        transform: at(320, 120),
        size: { width: 120, height: 80 },
        fills: [{ ...RED, visible: false }, GREEN],
      },
      {
        type: 'rectangle',
        transform: at(320, 220),
        size: { width: 120, height: 80 },
        opacity: 0,
        fills: [RED],
      },
    ]),
  },
  {
    name: 'texto',
    description: 'Acentos y ñ, bidireccional, pesos, decoración, mayúsculas, espaciado y gradiente',
    rect: { x: 0, y: 0, width: 480, height: 400 },
    file: file([
      {
        type: 'text',
        transform: at(16, 12),
        size: { width: 440, height: 30 },
        fills: [INK],
        characters: 'Árbol, ñandú, acción: ¿qué tal? ¡Ü!',
        style: { fontSize: 22 },
      },
      {
        type: 'text',
        transform: at(16, 52),
        size: { width: 440, height: 30 },
        fills: [INK],
        characters: 'Hola مرحبا بالعالم y שלום עולם 123',
        style: { fontSize: 20 },
      },
      {
        type: 'text',
        transform: at(16, 92),
        size: { width: 200, height: 30 },
        fills: [INK],
        characters: 'Liviano 200',
        style: { fontSize: 20, fontWeight: 200 },
      },
      {
        type: 'text',
        transform: at(240, 92),
        size: { width: 200, height: 30 },
        fills: [INK],
        characters: 'Pesado 800',
        style: { fontSize: 20, fontWeight: 800 },
      },
      {
        type: 'text',
        transform: at(16, 132),
        size: { width: 200, height: 30 },
        fills: [BLUE],
        characters: 'Subrayado',
        style: { fontSize: 20, textDecoration: 'underline' },
      },
      {
        type: 'text',
        transform: at(240, 132),
        size: { width: 200, height: 30 },
        fills: [RED],
        characters: 'Tachado',
        style: { fontSize: 20, textDecoration: 'strikethrough' },
      },
      {
        type: 'text',
        transform: at(16, 172),
        size: { width: 200, height: 30 },
        fills: [INK],
        characters: 'mayúsculas',
        style: { fontSize: 18, textCase: 'upper' },
      },
      {
        type: 'text',
        transform: at(240, 172),
        size: { width: 220, height: 30 },
        fills: [INK],
        characters: 'tipo título para todo',
        style: { fontSize: 18, textCase: 'title' },
      },
      {
        type: 'text',
        transform: at(16, 212),
        size: { width: 440, height: 30 },
        fills: [INK],
        characters: 'Espaciado amplio',
        style: { fontSize: 18, letterSpacing: { unit: 'percent', value: 20 } },
      },
      {
        type: 'text',
        transform: at(16, 252),
        size: { width: 440, height: 60 },
        fills: [
          {
            type: 'linear-gradient',
            stops: STOPS,
            transform: [1, 0, 0, 1, 0, 0],
          },
        ],
        characters: 'Gradiente',
        style: { fontSize: 48, fontWeight: 800 },
      },
      {
        type: 'text',
        transform: rotatedAt(40, 330, -8),
        size: { width: 300, height: 30 },
        fills: [VIOLET],
        opacity: 0.6,
        characters: 'Rotado y translúcido',
        style: { fontSize: 22 },
      },
    ]),
  },
  {
    name: 'texto-alineacion',
    description: 'Alineación horizontal y vertical, ajuste de línea e interlineado',
    rect: { x: 0, y: 0, width: 480, height: 420 },
    file: file([
      ...(['left', 'center', 'right', 'justify'] as const).map((textAlign, i) => ({
        type: 'text' as const,
        transform: at(16 + (i % 2) * 232, 16 + Math.floor(i / 2) * 120),
        size: { width: 216, height: 104 },
        autoResize: 'height',
        fills: [INK],
        characters: 'Un párrafo que se corta en varias líneas para ver la alineación.',
        style: { fontSize: 16, textAlign },
      })),
      ...(['top', 'center', 'bottom'] as const).map((_, i) => ({
        type: 'rectangle' as const,
        transform: at(16 + i * 152, 260),
        size: { width: 140, height: 80 },
        fills: [solid(0.93, 0.93, 0.95)],
      })),
      ...(['top', 'center', 'bottom'] as const).map((verticalAlign, i) => ({
        type: 'text' as const,
        transform: at(16 + i * 152, 260),
        size: { width: 140, height: 80 },
        autoResize: 'none',
        fills: [INK],
        characters: verticalAlign,
        style: { fontSize: 16, verticalAlign, textAlign: 'center' },
      })),
      {
        type: 'text',
        transform: at(16, 352),
        size: { width: 440, height: 60 },
        autoResize: 'height',
        fills: [INK],
        characters: 'Interlineado de 30 px\nen dos líneas',
        style: { fontSize: 14, lineHeight: { unit: 'px', value: 30 } },
      },
    ]),
  },
  {
    name: 'texto-tramos',
    description: 'Tramos con su propio peso, tamaño, itálica, decoración y relleno',
    rect: { x: 0, y: 0, width: 420, height: 120 },
    file: file([
      {
        type: 'text',
        transform: at(16, 16),
        size: { width: 380, height: 90 },
        autoResize: 'height',
        fills: [INK],
        characters: 'Un texto con negrita, grande, cursiva, rojo y subrayado en un mismo párrafo.',
        style: { fontSize: 18 },
        styleRuns: [
          { start: 13, end: 20, style: { fontWeight: 800 } },
          { start: 22, end: 28, style: { fontSize: 28 } },
          { start: 30, end: 37, style: { fontStyle: 'italic', fontWeight: 300 } },
          { start: 39, end: 43, style: { fills: [RED] } },
          { start: 46, end: 55, style: { textDecoration: 'underline', fills: [BLUE] } },
        ],
      },
    ]),
  },
  {
    name: 'densidad-2x',
    description: 'El mismo dibujo a 2 píxeles por unidad (pantallas de alta densidad)',
    rect: { x: 0, y: 0, width: 160, height: 100 },
    scale: 2,
    file: file([
      {
        type: 'rectangle',
        transform: at(10, 10),
        size: { width: 60, height: 40 },
        cornerRadius: 8,
        fills: [BLUE],
        strokes: [INK],
        strokeWeight: 1,
      },
      { type: 'ellipse', transform: at(90, 20), size: { width: 50, height: 50 }, fills: [RED] },
      {
        type: 'line',
        transform: rotatedAt(10, 70, -10),
        size: { width: 140, height: 0 },
        strokes: [INK],
        strokeWeight: 1,
      },
    ]),
  },
  {
    name: 'efectos',
    description: 'Sombras exteriores e interiores (con propagación), desenfoque de capa y de fondo',
    rect: box,
    file: file([
      {
        type: 'rectangle',
        transform: at(20, 20),
        size: { width: 120, height: 80 },
        cornerRadius: 12,
        fills: [solid(1, 1, 1)],
        effects: [{ type: 'drop-shadow', offset: { x: 0, y: 6 }, radius: 12 }],
      },
      {
        type: 'ellipse',
        transform: at(180, 20),
        size: { width: 100, height: 80 },
        fills: [YELLOW],
        effects: [
          {
            type: 'drop-shadow',
            color: { r: 1, g: 0.1, b: 0.29, a: 0.8 },
            offset: { x: 8, y: 8 },
            radius: 0,
            spread: 4,
          },
        ],
      },
      {
        type: 'rectangle',
        transform: at(320, 20),
        size: { width: 120, height: 80 },
        fills: [BLUE],
        effects: [
          {
            type: 'inner-shadow',
            color: { r: 0, g: 0, b: 0, a: 0.6 },
            offset: { x: 4, y: 4 },
            radius: 8,
          },
          {
            type: 'inner-shadow',
            color: { r: 1, g: 0.9, b: 0, a: 1 },
            offset: { x: -2, y: -2 },
            radius: 2,
            spread: 3,
          },
        ],
      },
      {
        type: 'star',
        transform: at(20, 150),
        size: { width: 120, height: 120 },
        fills: [VIOLET],
        effects: [{ type: 'layer-blur', radius: 8 }],
      },
      {
        type: 'rectangle',
        transform: at(190, 150),
        size: { width: 40, height: 140 },
        fills: [RED],
      },
      {
        type: 'rectangle',
        transform: at(250, 150),
        size: { width: 40, height: 140 },
        fills: [GREEN],
      },
      {
        type: 'rectangle',
        transform: at(170, 190),
        size: { width: 140, height: 60 },
        cornerRadius: 8,
        fills: [solid(1, 1, 1, 0.3)],
        effects: [{ type: 'background-blur', radius: 10 }],
      },
      {
        type: 'frame',
        transform: at(340, 150),
        size: { width: 100, height: 100 },
        fills: [],
        effects: [
          {
            type: 'drop-shadow',
            offset: { x: 0, y: 4 },
            radius: 4,
            color: { r: 0, g: 0, b: 0, a: 0.5 },
          },
        ],
        children: [
          { type: 'ellipse', transform: at(10, 10), size: { width: 40, height: 40 }, fills: [RED] },
          {
            type: 'rectangle',
            transform: at(50, 50),
            size: { width: 40, height: 40 },
            fills: [BLUE],
          },
        ],
      },
    ]),
  },
  {
    name: 'booleanas',
    description: 'Unión, resta, intersección y exclusión vivas, con relleno, trazo y anidadas',
    rect: { x: 0, y: 0, width: 480, height: 260 },
    file: file([
      {
        type: 'boolean',
        booleanOperation: 'union',
        transform: at(20, 20),
        fills: [VIOLET],
        strokes: [INK],
        strokeWeight: 2,
        children: [
          { type: 'rectangle', transform: at(0, 0), size: { width: 70, height: 70 }, fills: [RED] },
          {
            type: 'ellipse',
            transform: at(30, 30),
            size: { width: 70, height: 70 },
            fills: [BLUE],
          },
        ],
      },
      {
        type: 'boolean',
        booleanOperation: 'subtract',
        transform: at(135, 20),
        fills: [VIOLET],
        strokes: [INK],
        strokeWeight: 2,
        children: [
          { type: 'rectangle', transform: at(0, 0), size: { width: 70, height: 70 }, fills: [RED] },
          {
            type: 'ellipse',
            transform: at(30, 30),
            size: { width: 70, height: 70 },
            fills: [BLUE],
          },
        ],
      },
      {
        type: 'boolean',
        booleanOperation: 'intersect',
        transform: at(250, 20),
        fills: [VIOLET],
        strokes: [INK],
        strokeWeight: 2,
        children: [
          { type: 'rectangle', transform: at(0, 0), size: { width: 70, height: 70 }, fills: [RED] },
          {
            type: 'ellipse',
            transform: at(30, 30),
            size: { width: 70, height: 70 },
            fills: [BLUE],
          },
        ],
      },
      {
        type: 'boolean',
        booleanOperation: 'exclude',
        transform: at(365, 20),
        fills: [VIOLET],
        strokes: [INK],
        strokeWeight: 2,
        children: [
          { type: 'rectangle', transform: at(0, 0), size: { width: 70, height: 70 }, fills: [RED] },
          {
            type: 'ellipse',
            transform: at(30, 30),
            size: { width: 70, height: 70 },
            fills: [BLUE],
          },
        ],
      },
      {
        type: 'boolean',
        booleanOperation: 'subtract',
        transform: at(20, 150),
        fills: [{ type: 'linear-gradient', stops: STOPS }],
        children: [
          {
            type: 'rectangle',
            transform: at(0, 0),
            size: { width: 200, height: 90 },
            cornerRadius: 20,
          },
          {
            type: 'boolean',
            booleanOperation: 'union',
            children: [
              { type: 'ellipse', transform: at(20, 20), size: { width: 50, height: 50 } },
              { type: 'star', transform: at(90, 10), size: { width: 70, height: 70 } },
            ],
          },
        ],
      },
      {
        type: 'boolean',
        booleanOperation: 'union',
        transform: at(260, 150),
        fills: [GREEN],
        effects: [{ type: 'drop-shadow', offset: { x: 4, y: 4 }, radius: 0 }],
        children: [
          { type: 'rectangle', transform: rotatedAt(40, 0, 30), size: { width: 60, height: 60 } },
          {
            type: 'rectangle',
            transform: at(90, 20),
            size: { width: 60, height: 60 },
            visible: false,
          },
          { type: 'polygon', transform: at(100, 10), size: { width: 80, height: 70 } },
        ],
      },
    ]),
  },
  {
    name: 'mascaras',
    description:
      'Máscaras de alfa, de forma y de luminancia, y una máscara que no recorta a lo de abajo',
    rect: { x: 0, y: 0, width: 480, height: 200 },
    file: file([
      {
        type: 'group',
        children: [
          {
            type: 'rectangle',
            transform: at(0, 0),
            size: { width: 160, height: 40 },
            fills: [YELLOW],
          },
          {
            type: 'ellipse',
            transform: at(20, 20),
            size: { width: 120, height: 120 },
            fills: [
              {
                type: 'radial-gradient',
                stops: [
                  { position: 0, color: { r: 0, g: 0, b: 0, a: 1 } },
                  { position: 1, color: { r: 0, g: 0, b: 0, a: 0 } },
                ],
              },
            ],
            isMask: true,
          },
          {
            type: 'rectangle',
            transform: at(0, 0),
            size: { width: 160, height: 160 },
            fills: [RED],
          },
          {
            type: 'rectangle',
            transform: at(80, 0),
            size: { width: 80, height: 160 },
            fills: [BLUE],
          },
        ],
      },
      {
        type: 'group',
        children: [
          {
            type: 'star',
            transform: at(170, 20),
            size: { width: 120, height: 120 },
            fills: [solid(0, 0, 0, 0.2)],
            isMask: true,
            maskType: 'vector',
          },
          {
            type: 'rectangle',
            transform: at(160, 0),
            size: { width: 140, height: 80 },
            fills: [GREEN],
          },
          {
            type: 'rectangle',
            transform: at(160, 80),
            size: { width: 140, height: 80 },
            fills: [VIOLET],
          },
        ],
      },
      {
        type: 'group',
        children: [
          {
            type: 'rectangle',
            transform: at(320, 20),
            size: { width: 140, height: 140 },
            fills: [
              {
                type: 'linear-gradient',
                stops: [
                  { position: 0, color: { r: 0, g: 0, b: 0 } },
                  { position: 1, color: { r: 1, g: 1, b: 1 } },
                ],
              },
            ],
            isMask: true,
            maskType: 'luminance',
          },
          {
            type: 'rectangle',
            transform: at(320, 20),
            size: { width: 140, height: 140 },
            fills: [RED],
          },
        ],
      },
    ]),
  },
];

export const IMAGE_KEY = 'c'.repeat(64);

const image = (scaleMode: string, extra: Record<string, unknown> = {}) => ({
  type: 'image' as const,
  asset: IMAGE_KEY,
  imageSize: { width: 40, height: 20 },
  scaleMode,
  ...extra,
});

/** Rellenos de imagen (necesita la imagen de prueba cargada en una `ImageLibrary`). */
export function imagesCase(): RenderCase {
  const frame = (x: number, y: number, fill: unknown, extra: Record<string, unknown> = {}) => ({
    type: 'rectangle' as const,
    transform: at(x, y),
    size: { width: 100, height: 100 },
    fills: [solid(0.9, 0.9, 0.9), fill],
    strokes: [INK],
    strokeWeight: 1,
    ...extra,
  });
  return {
    name: 'imagenes',
    description: 'Rellenos de imagen con sus modos de escala y ajustes',
    rect: { x: 0, y: 0, width: 480, height: 260 },
    file: file([
      frame(10, 10, image('fill')),
      frame(130, 10, image('fit')),
      frame(250, 10, image('crop', { transform: [0.5, 0, 0, 0.5, 0.25, 0.25] })),
      frame(370, 10, image('tile', { scale: 0.5 })),
      frame(10, 140, image('fill', { filters: { saturation: -1 } })),
      frame(130, 140, image('fill', { filters: { exposure: 0.6 } })),
      frame(250, 140, image('fill', { filters: { contrast: -0.6 } }), { cornerRadius: 50 }),
      frame(370, 140, image('fit', { opacity: 0.5 }), {
        effects: [{ type: 'drop-shadow', offset: { x: 0, y: 4 }, radius: 6 }],
      }),
    ]),
  };
}
