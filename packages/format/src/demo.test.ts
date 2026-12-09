/**
 * Archivo de demostración de la Fase 1 (H10): muestra en un documento todo lo que hace Oblicua Canvas
 * 0.1 (marcos, formas, gradientes, trazos, fusión, textos con tramos, vectores, guías). Se
 * genera desde acá, así siempre es válido; para regenerarlo: `pnpm test -u`.
 */
import { describe, expect, it } from 'vitest';
import { parseOblicua, serializeOblicuaJson } from './io';
import { FORMAT_VERSION } from './schema/file';

type Json = Record<string, unknown>;
let counter = 0;
const id = (prefix: string) => `demo-${prefix}-${++counter}`;
const rgb = (hex: string) => ({
  r: Number.parseInt(hex.slice(1, 3), 16) / 255,
  g: Number.parseInt(hex.slice(3, 5), 16) / 255,
  b: Number.parseInt(hex.slice(5, 7), 16) / 255,
});
const solid = (hex: string, opacity = 1) => ({ type: 'solid', color: rgb(hex), opacity });
const at = (x: number, y: number) => [1, 0, 0, 1, x, y];
const rotated = (x: number, y: number, degrees: number) => {
  const r = (degrees * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), x, y];
};
const gradient = (type: string, colors: string[]) => ({
  type,
  stops: colors.map((hex, i) => ({ position: i / (colors.length - 1), color: rgb(hex) })),
});
const BAJADA = 'El editor de diseño local-first, con formato abierto y render nativo.';
/** Rango de una frase dentro de un texto (para los tramos). */
const range = (text: string, phrase: string) => ({
  start: text.indexOf(phrase),
  end: text.indexOf(phrase) + phrase.length,
});
const BRAND = ['#ff1a4b', '#b23df5', '#10d0ff'];
const INK = '#1a1820';
const PAPER = '#ffffff';

const text = (
  name: string,
  x: number,
  y: number,
  width: number,
  characters: string,
  style: Json,
  extra: Json = {},
) => ({
  id: id('texto'),
  type: 'text',
  name,
  transform: at(x, y),
  size: { width, height: Math.ceil(((style.fontSize as number) ?? 16) * 1.4) },
  autoResize: 'height',
  fills: [solid(INK)],
  characters,
  style,
  ...extra,
});

function portada(): Json {
  return {
    id: id('marco'),
    type: 'frame',
    name: 'Portada',
    transform: at(0, 0),
    size: { width: 960, height: 600 },
    cornerRadius: 24,
    fills: [
      { ...gradient('linear-gradient', ['#1a1820', '#2b1f45']), transform: [0, 1, -1, 0, 1, 0] },
    ],
    children: [
      {
        id: id('forma'),
        type: 'ellipse',
        name: 'Luz',
        transform: at(560, -180),
        size: { width: 560, height: 560 },
        opacity: 0.55,
        blendMode: 'screen',
        fills: [gradient('radial-gradient', ['#b23df5', '#1a1820'])],
      },
      text(
        'Marca',
        64,
        72,
        600,
        'Oblicua Canvas',
        {
          fontFamily: 'Montserrat',
          fontWeight: 800,
          fontSize: 112,
          letterSpacing: { unit: 'percent', value: -2 },
        },
        { fills: [gradient('linear-gradient', BRAND)] },
      ),
      text(
        'Bajada',
        64,
        232,
        560,
        BAJADA,
        { fontSize: 24, lineHeight: { unit: 'percent', value: 140 } },
        {
          fills: [solid(PAPER, 0.86)],
          styleRuns: [
            { ...range(BAJADA, 'local-first'), style: { fontWeight: 800 } },
            { ...range(BAJADA, 'formato abierto'), style: { fills: [solid('#10d0ff')] } },
          ],
        },
      ),
      {
        id: id('forma'),
        type: 'star',
        name: 'Estrella',
        transform: rotated(96, 400, -8),
        size: { width: 120, height: 120 },
        pointCount: 5,
        cornerRadius: 6,
        fills: [gradient('angular-gradient', ['#ffe600', '#ff1a4b', '#ffe600'])],
      },
      {
        id: id('forma'),
        type: 'polygon',
        name: 'Hexágono',
        transform: at(260, 410),
        size: { width: 110, height: 110 },
        pointCount: 6,
        fills: [],
        strokes: [solid('#10d0ff')],
        strokeWeight: 6,
        strokeAlign: 'inside',
      },
      {
        id: id('forma'),
        type: 'rectangle',
        name: 'Rectángulo',
        transform: rotated(440, 400, 12),
        size: { width: 140, height: 100 },
        cornerRadius: [32, 8, 32, 8],
        fills: [gradient('diamond-gradient', ['#b23df5', '#ff1a4b'])],
      },
      {
        id: id('vector'),
        type: 'vector',
        name: 'Onda',
        transform: at(620, 420),
        size: { width: 280, height: 80 },
        fills: [],
        strokes: [gradient('linear-gradient', BRAND)],
        strokeWeight: 8,
        strokeCap: 'round',
        network: {
          vertices: [
            { x: 0, y: 40 },
            { x: 140, y: 40 },
            { x: 280, y: 40 },
          ],
          segments: [
            { start: 0, end: 1, tangentStart: { x: 46, y: -60 }, tangentEnd: { x: -46, y: -60 } },
            { start: 1, end: 2, tangentStart: { x: 46, y: 60 }, tangentEnd: { x: -46, y: 60 } },
          ],
        },
      },
      {
        id: id('forma'),
        type: 'line',
        name: 'Línea',
        transform: at(64, 540),
        size: { width: 832, height: 0 },
        strokes: [solid(PAPER, 0.35)],
        strokeWeight: 2,
        strokeDashes: [8, 8],
      },
    ],
  };
}

function tarjeta(x: number, y: number, title: string, body: string, accent: string): Json {
  return {
    id: id('marco'),
    type: 'frame',
    name: title,
    transform: at(x, y),
    size: { width: 300, height: 200 },
    cornerRadius: 16,
    fills: [solid(PAPER)],
    strokes: [solid('#e4e1ea')],
    strokeWeight: 1,
    strokeAlign: 'inside',
    // Sombra suave de tarjeta (formato 1.1).
    effects: [
      {
        type: 'drop-shadow',
        color: { r: 0.1, g: 0.08, b: 0.2, a: 0.12 },
        offset: { x: 0, y: 8 },
        radius: 24,
      },
    ],
    children: [
      {
        id: id('forma'),
        type: 'rectangle',
        name: 'Acento',
        transform: at(24, 24),
        size: { width: 40, height: 40 },
        cornerRadius: 12,
        fills: [solid(accent)],
      },
      text('Título', 24, 84, 252, title, { fontWeight: 700, fontSize: 20 }),
      text(
        'Cuerpo',
        24,
        120,
        252,
        body,
        { fontSize: 14, lineHeight: { unit: 'percent', value: 150 } },
        {
          fills: [solid('#5c5867')],
        },
      ),
    ],
  };
}

// ── Fase 2: componentes, variables, auto-layout y booleanas ───────────────────

const FONDO_CLARO = rgb('#ffffff');
const FONDO_OSCURO = rgb('#1a1820');
const TEXTO_CLARO = rgb('#1a1820');
const TEXTO_OSCURO = rgb('#f4f2f8');

/** El botón: un componente con fondo y etiqueta vinculados a las variables del tema. */
function boton(
  kind: 'component' | 'instance',
  x: number,
  y: number,
  dark: boolean,
  refs: { fondo: string; etiqueta: string } | undefined,
): Json {
  const background = dark ? FONDO_OSCURO : FONDO_CLARO;
  const ink = dark ? TEXTO_OSCURO : TEXTO_CLARO;
  const fondo = {
    id: kind === 'component' ? 'demo-boton-fondo' : id('copia'),
    type: 'rectangle',
    name: 'Fondo',
    size: { width: 160, height: 48 },
    cornerRadius: 12,
    fills: [{ type: 'solid', color: background }],
    strokes: [solid('#b23df5')],
    strokeWeight: 2,
    strokeAlign: 'inside',
    boundVariables: { 'fills/0': 'demo-var-fondo' },
    ...(refs ? { componentRef: refs.fondo } : {}),
  };
  const etiqueta = {
    ...text('Etiqueta', 24, 13, 112, 'Comenzar', {
      fontSize: 16,
      fontWeight: 600,
      textAlign: 'center',
    }),
    id: kind === 'component' ? 'demo-boton-etiqueta' : id('copia'),
    fills: [{ type: 'solid', color: ink }],
    boundVariables: { 'fills/0': 'demo-var-texto' },
    ...(refs ? { componentRef: refs.etiqueta } : {}),
  };
  return {
    id: kind === 'component' ? 'demo-boton' : id('instancia'),
    type: kind,
    name: 'Botón',
    transform: at(x, y),
    size: { width: 160, height: 48 },
    fills: [],
    clipsContent: false,
    ...(kind === 'instance' ? { componentId: 'demo-boton' } : {}),
    children: [fondo, etiqueta],
  };
}

function fase2(): Json[] {
  const refs = { fondo: 'demo-boton-fondo', etiqueta: 'demo-boton-etiqueta' };
  return [
    boton('component', 0, 0, false, undefined),
    {
      id: 'demo-claro',
      type: 'frame',
      name: 'Tema claro',
      transform: at(0, 120),
      size: { width: 240, height: 112 },
      fills: [solid('#f4f2f8')],
      cornerRadius: 16,
      layout: {
        mode: 'vertical',
        gap: 8,
        padding: { top: 32, right: 40, bottom: 32, left: 40 },
        counterAlign: 'center',
        sizing: { horizontal: 'hug', vertical: 'hug' },
      },
      children: [boton('instance', 40, 32, false, refs)],
    },
    {
      id: 'demo-oscuro',
      type: 'frame',
      name: 'Tema oscuro',
      transform: at(280, 120),
      size: { width: 240, height: 112 },
      fills: [solid('#0f0e14')],
      cornerRadius: 16,
      variableModes: { 'demo-tema': 'demo-modo-oscuro' },
      layout: {
        mode: 'vertical',
        gap: 8,
        padding: { top: 32, right: 40, bottom: 32, left: 40 },
        counterAlign: 'center',
        sizing: { horizontal: 'hug', vertical: 'hug' },
      },
      children: [boton('instance', 40, 32, true, refs)],
    },
    {
      id: 'demo-booleana',
      type: 'boolean',
      name: 'Insignia',
      booleanOperation: 'subtract',
      transform: at(560, 120),
      fills: [gradient('linear-gradient', BRAND)],
      children: [
        { id: id('forma'), type: 'ellipse', name: 'Círculo', size: { width: 112, height: 112 } },
        {
          id: id('forma'),
          type: 'star',
          name: 'Estrella',
          transform: at(26, 26),
          size: { width: 60, height: 60 },
        },
      ],
    },
  ];
}

function demo(): Json {
  return {
    formatVersion: FORMAT_VERSION,
    generator: 'Oblicua Canvas 0.2.0 (demostración)',
    document: {
      id: 'demo-documento',
      type: 'document',
      name: 'Demostración de Oblicua Canvas 0.2',
      variableCollections: [
        {
          id: 'demo-tema',
          name: 'Tema',
          modes: [
            { id: 'demo-modo-claro', name: 'Claro' },
            { id: 'demo-modo-oscuro', name: 'Oscuro' },
          ],
          defaultModeId: 'demo-modo-claro',
        },
      ],
      variables: [
        {
          id: 'demo-var-fondo',
          name: 'Fondo',
          collectionId: 'demo-tema',
          type: 'color',
          valuesByMode: { 'demo-modo-claro': FONDO_CLARO, 'demo-modo-oscuro': FONDO_OSCURO },
        },
        {
          id: 'demo-var-texto',
          name: 'Texto',
          collectionId: 'demo-tema',
          type: 'color',
          valuesByMode: { 'demo-modo-claro': TEXTO_CLARO, 'demo-modo-oscuro': TEXTO_OSCURO },
        },
      ],
      children: [
        {
          id: 'demo-pagina-portada',
          type: 'page',
          name: 'Portada',
          background: { r: 0.06, g: 0.055, b: 0.08 },
          guides: [
            { axis: 'x', offset: 64 },
            { axis: 'y', offset: 72 },
          ],
          children: [portada()],
        },
        {
          id: 'demo-pagina-tarjetas',
          type: 'page',
          name: 'Tarjetas',
          children: [
            tarjeta(
              0,
              0,
              'Local-first',
              'Todo se guarda en el dispositivo y funciona sin conexión.',
              '#ff1a4b',
            ),
            tarjeta(
              340,
              0,
              'Formato abierto',
              'Un .ocanvas es un ZIP con JSON documentado y un esquema.',
              '#b23df5',
            ),
            tarjeta(
              680,
              0,
              'Render nativo',
              'CanvasKit (Skia) sobre WebGL2: lo mismo en pantalla y al exportar.',
              '#10d0ff',
            ),
          ],
        },
        {
          id: 'demo-pagina-fase-2',
          type: 'page',
          name: 'Fase 2',
          children: fase2(),
        },
      ],
    },
  };
}

describe('archivo de demostración', () => {
  it('es válido y está al día (regenerar con `pnpm test -u`)', async () => {
    const result = parseOblicua(demo());
    expect(result.ok, result.ok ? '' : JSON.stringify(result.issues)).toBe(true);
    if (!result.ok) return;
    await expect(serializeOblicuaJson(result.file)).toMatchFileSnapshot(
      '../fixtures/demo.ocanvas.json',
    );
  });
});
