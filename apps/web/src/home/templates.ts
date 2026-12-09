/**
 * Plantillas de la comunidad (pantalla de Inicio): archivos para empezar rápido. Se arman en
 * código para que siempre sean válidos con la versión actual del formato; abrir una crea una
 * copia en el dispositivo (como "Duplicar" en la comunidad de Figma).
 */
import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { createId } from '@oblicua-canvas/core';
import { FORMAT_VERSION, OblicuaFile, parseOblicua } from '@oblicua-canvas/format';

type Json = Record<string, unknown>;
type Rgb = { r: number; g: number; b: number; a: number };

const hex = (value: string, a = 1): Rgb => {
  const n = Number.parseInt(value.replace('#', ''), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a };
};
const solid = (color: Rgb) => [{ type: 'solid', color }];
const at = (x: number, y: number) => [1, 0, 0, 1, x, y];

function rect(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Rgb,
  radius = 0,
): Json {
  return {
    id: createId(),
    type: 'rectangle',
    name,
    transform: at(x, y),
    size: { width: w, height: h },
    fills: solid(color),
    cornerRadius: radius,
  };
}

function ellipse(name: string, x: number, y: number, d: number, color: Rgb): Json {
  return {
    id: createId(),
    type: 'ellipse',
    name,
    transform: at(x, y),
    size: { width: d, height: d },
    fills: solid(color),
  };
}

function text(
  characters: string,
  x: number,
  y: number,
  width: number,
  options: { size?: number; weight?: number; color?: Rgb; align?: string; family?: string } = {},
): Json {
  const size = options.size ?? 16;
  return {
    id: createId(),
    type: 'text',
    name: characters.split('\n')[0]?.slice(0, 40) ?? '',
    transform: at(x, y),
    size: { width, height: Math.ceil(size * 1.3) * characters.split('\n').length },
    fills: solid(options.color ?? hex('#16131c')),
    characters,
    style: {
      fontFamily: options.family ?? 'Manrope',
      fontWeight: options.weight ?? 400,
      fontSize: size,
      textAlign: options.align ?? 'left',
    },
    autoResize: 'height',
  };
}

function frame(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: Rgb,
  children: Json[],
): Json {
  return {
    id: createId(),
    type: 'frame',
    name,
    transform: at(x, y),
    size: { width: w, height: h },
    fills: solid(fill),
    clipsContent: true,
    children,
  };
}

function file(
  name: string,
  pageName: string,
  frames: Json[],
  background = hex('#1a1820'),
): OblicuaFile {
  return OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    generator: 'Oblicua Canvas (plantilla)',
    document: {
      id: createId(),
      type: 'document',
      name,
      children: [{ id: createId(), type: 'page', name: pageName, background, children: frames }],
    },
  });
}

// ── Paleta de las plantillas ─────────────────────────────────────────────────────

const INK = hex('#16131c');
const MUTED = hex('#6b6478');
const PAPER = hex('#ffffff');
const SOFT = hex('#f4f1f8');
const LINE = hex('#e6e1ee');
const VIOLET = hex('#7c3aed');
const VIOLET_SOFT = hex('#ede4ff');
const CORAL = hex('#ff6b5b');
const SUN = hex('#ffc94a');
const MINT = hex('#2fd4a3');
const NIGHT = hex('#120f1a');

// ── App móvil ───────────────────────────────────────────────────────────────────

function mobileApp(): OblicuaFile {
  const W = 402;
  const H = 874;
  const welcome = frame('Bienvenida', 0, 0, W, H, PAPER, [
    rect('Ilustración', 24, 96, W - 48, 360, VIOLET_SOFT, 28),
    ellipse('Sol', 250, 140, 90, SUN),
    ellipse('Círculo', 70, 290, 120, VIOLET),
    rect('Bloque', 190, 300, 150, 110, CORAL, 24),
    text('Organizá tu semana sin estrés', 24, 500, W - 48, { size: 32, weight: 800, color: INK }),
    text('Tareas, recordatorios y hábitos en un solo lugar.', 24, 594, W - 48, {
      size: 17,
      color: MUTED,
    }),
    rect('Botón principal', 24, 740, W - 48, 56, VIOLET, 16),
    text('Empezar', 24, 757, W - 48, { size: 17, weight: 700, color: PAPER, align: 'center' }),
    text('Ya tengo una cuenta', 24, 812, W - 48, {
      size: 15,
      weight: 600,
      color: VIOLET,
      align: 'center',
    }),
  ]);
  const card = (y: number, title: string, detail: string, color: Rgb) => [
    rect(`Tarjeta ${title}`, 24, y, W - 48, 88, PAPER, 20),
    rect(`Marca ${title}`, 40, y + 20, 48, 48, color, 14),
    text(title, 104, y + 20, 240, { size: 17, weight: 700 }),
    text(detail, 104, y + 46, 240, { size: 14, color: MUTED }),
  ];
  const home = frame('Inicio', 460, 0, W, H, SOFT, [
    text('Hola, Ana', 24, 72, 260, { size: 28, weight: 800 }),
    text('Tenés 3 tareas para hoy', 24, 112, 300, { size: 15, color: MUTED }),
    ellipse('Avatar', W - 72, 72, 48, CORAL),
    rect('Resumen', 24, 164, W - 48, 150, VIOLET, 24),
    text('Progreso de la semana', 44, 188, 300, { size: 15, weight: 600, color: PAPER }),
    text('68 %', 44, 220, 200, { size: 44, weight: 800, color: PAPER }),
    rect('Barra', 44, 284, W - 88, 8, hex('#ffffff', 0.25), 4),
    rect('Avance', 44, 284, (W - 88) * 0.68, 8, PAPER, 4),
    text('Hoy', 24, 346, 200, { size: 20, weight: 800 }),
    ...card(386, 'Diseñar la portada', '10:00 · Trabajo', SUN),
    ...card(490, 'Correr 5 km', '18:30 · Salud', MINT),
    ...card(594, 'Leer 20 páginas', '22:00 · Hábitos', CORAL),
    rect('Barra de navegación', 0, H - 88, W, 88, PAPER),
    ellipse('Inicio activo', 56, H - 62, 28, VIOLET),
    ellipse('Calendario', 160, H - 62, 28, LINE),
    ellipse('Estadísticas', 264, H - 62, 28, LINE),
    ellipse('Ajustes', 352, H - 62, 28, LINE),
  ]);
  const row = (y: number, label: string, value: string) => [
    text(label, 24, y, 220, { size: 16 }),
    text(value, W - 184, y, 160, { size: 16, color: MUTED, align: 'right' }),
    rect(`Línea ${label}`, 24, y + 36, W - 48, 1, LINE),
  ];
  const profile = frame('Perfil', 920, 0, W, H, PAPER, [
    rect('Portada', 0, 0, W, 220, VIOLET_SOFT),
    ellipse('Foto', W / 2 - 56, 160, 112, CORAL),
    text('Ana Martínez', 24, 290, W - 48, { size: 26, weight: 800, align: 'center' }),
    text('Diseñadora · Mendoza', 24, 330, W - 48, { size: 15, color: MUTED, align: 'center' }),
    rect('Botón editar', W / 2 - 90, 372, 180, 44, SOFT, 22),
    text('Editar perfil', W / 2 - 90, 383, 180, { size: 15, weight: 700, align: 'center' }),
    ...row(460, 'Notificaciones', 'Activadas'),
    ...row(520, 'Idioma', 'Español'),
    ...row(580, 'Tema', 'Claro'),
    ...row(640, 'Privacidad', ''),
    text('Cerrar sesión', 24, 720, W - 48, { size: 16, weight: 700, color: CORAL }),
  ]);
  return file('App móvil', 'Pantallas', [welcome, home, profile]);
}

// ── Presentación ────────────────────────────────────────────────────────────────

function presentation(): OblicuaFile {
  const W = 1920;
  const H = 1080;
  const cover = frame('Portada', 0, 0, W, H, NIGHT, [
    ellipse('Brillo', 1180, -220, 900, hex('#7c3aed', 0.55)),
    ellipse('Brillo 2', 1500, 560, 520, hex('#ff6b5b', 0.45)),
    text('Plan 2027', 140, 380, 1200, {
      size: 140,
      weight: 800,
      color: PAPER,
      family: 'Montserrat',
    }),
    text('Cómo vamos a crecer el próximo año', 146, 570, 1200, { size: 48, color: hex('#cfc8dc') }),
    text('Equipo de Producto · Marzo', 146, 900, 900, { size: 32, color: hex('#8f86a0') }),
  ]);
  const bullet = (y: number, number: string, title: string, detail: string) => [
    ellipse(`Número ${number}`, 140, y, 72, VIOLET_SOFT),
    text(number, 140, y + 14, 72, { size: 34, weight: 800, color: VIOLET, align: 'center' }),
    text(title, 250, y - 4, 1300, { size: 48, weight: 700 }),
    text(detail, 250, y + 60, 1300, { size: 30, color: MUTED }),
  ];
  const agenda = frame('Agenda', 0, 1180, W, H, PAPER, [
    text('Agenda', 140, 120, 1200, { size: 88, weight: 800, family: 'Montserrat' }),
    ...bullet(320, '1', 'Dónde estamos', 'Resultados del año y aprendizajes.'),
    ...bullet(520, '2', 'Hacia dónde vamos', 'Tres apuestas para el próximo año.'),
    ...bullet(720, '3', 'Cómo lo hacemos', 'Equipos, tiempos y próximos pasos.'),
  ]);
  const metric = (x: number, value: string, label: string, color: Rgb) => [
    rect(`Métrica ${label}`, x, 380, 500, 420, SOFT, 40),
    text(value, x + 50, 450, 420, { size: 120, weight: 800, color, family: 'Montserrat' }),
    text(label, x + 50, 640, 400, { size: 34, color: MUTED }),
  ];
  const numbers = frame('Resultados', 0, 2360, W, H, PAPER, [
    text('Resultados', 140, 120, 1200, { size: 88, weight: 800, family: 'Montserrat' }),
    ...metric(140, '+42 %', 'Usuarios activos', VIOLET),
    ...metric(710, '4,8', 'Valoración media', CORAL),
    ...metric(1280, '12', 'Países nuevos', MINT),
  ]);
  return file('Presentación', 'Diapositivas', [cover, agenda, numbers]);
}

// ── Redes sociales ──────────────────────────────────────────────────────────────

function social(): OblicuaFile {
  const post = frame('Publicación de Instagram', 0, 0, 1080, 1350, CORAL, [
    ellipse('Círculo', 600, -160, 700, SUN),
    rect('Tarjeta', 80, 760, 920, 480, PAPER, 48),
    text('Nueva colección', 140, 820, 800, { size: 54, weight: 800, family: 'Montserrat' }),
    text('Diseños hechos a mano, edición limitada.', 140, 910, 800, { size: 34, color: MUTED }),
    rect('Botón', 140, 1080, 360, 96, INK, 48),
    text('Ver más', 140, 1105, 360, { size: 34, weight: 700, color: PAPER, align: 'center' }),
  ]);
  const story = frame('Historia', 1180, 0, 1080, 1920, VIOLET, [
    ellipse('Brillo', -200, 1200, 900, hex('#ff6b5b', 0.6)),
    text('HOY', 100, 260, 880, { size: 64, weight: 800, color: SUN, family: 'Montserrat' }),
    text('Charla en vivo\n19:00 h', 100, 360, 880, {
      size: 120,
      weight: 800,
      color: PAPER,
      family: 'Montserrat',
    }),
    rect('Sticker', 100, 1500, 520, 120, PAPER, 60),
    text('Activar recordatorio', 100, 1538, 520, { size: 36, weight: 700, align: 'center' }),
  ]);
  const thumbnail = frame('Miniatura de YouTube', 2360, 0, 1280, 720, NIGHT, [
    rect('Franja', 0, 0, 560, 720, VIOLET),
    text('5 trucos de diseño', 620, 200, 620, {
      size: 84,
      weight: 800,
      color: PAPER,
      family: 'Montserrat',
    }),
    text('que nadie te cuenta', 620, 420, 620, { size: 48, color: SUN }),
    ellipse('Cara', 120, 180, 340, SUN),
  ]);
  return file('Redes sociales', 'Publicaciones', [post, story, thumbnail]);
}

// ── Landing web ─────────────────────────────────────────────────────────────────

function landing(): OblicuaFile {
  const W = 1440;
  const feature = (x: number, title: string, detail: string, color: Rgb) => [
    rect(`Tarjeta ${title}`, x, 820, 400, 300, SOFT, 28),
    rect(`Ícono ${title}`, x + 40, 860, 64, 64, color, 18),
    text(title, x + 40, 950, 320, { size: 26, weight: 700 }),
    text(detail, x + 40, 994, 320, { size: 18, color: MUTED }),
  ];
  const page = frame('Landing', 0, 0, W, 1400, PAPER, [
    text('Lumen', 120, 40, 200, { size: 26, weight: 800, family: 'Montserrat' }),
    text('Producto', 760, 46, 120, { size: 17, color: MUTED }),
    text('Precios', 880, 46, 120, { size: 17, color: MUTED }),
    text('Clientes', 990, 46, 120, { size: 17, color: MUTED }),
    rect('Botón de la barra', 1160, 30, 160, 48, INK, 24),
    text('Probar gratis', 1160, 43, 160, { size: 16, weight: 700, color: PAPER, align: 'center' }),
    text('Diseñá, construí y lanzá en una sola herramienta', 120, 200, 760, {
      size: 64,
      weight: 800,
      family: 'Montserrat',
    }),
    text('Para equipos que quieren pasar de la idea al producto sin fricción.', 120, 440, 640, {
      size: 22,
      color: MUTED,
    }),
    rect('Botón principal', 120, 540, 220, 60, VIOLET, 30),
    text('Empezar ahora', 120, 557, 220, { size: 18, weight: 700, color: PAPER, align: 'center' }),
    rect('Captura', 900, 180, 420, 480, VIOLET_SOFT, 32),
    rect('Ventana', 940, 230, 340, 220, PAPER, 18),
    ellipse('Punto', 1180, 500, 100, CORAL),
    rect('Barra', 960, 260, 200, 18, LINE, 9),
    rect('Barra 2', 960, 300, 280, 18, LINE, 9),
    ...feature(120, 'Colaboración', 'Todo el equipo en el mismo archivo, en tiempo real.', VIOLET),
    ...feature(520, 'Componentes', 'Diseños que se mantienen consistentes solos.', CORAL),
    ...feature(920, 'Código', 'Exportá a React, HTML, Flutter y más.', MINT),
    rect('Pie', 0, 1240, W, 160, NIGHT),
    text('© 2027 Lumen', 120, 1306, 400, { size: 16, color: hex('#8f86a0') }),
  ]);
  return file('Landing web', 'Sitio', [page], hex('#e8e5ee'));
}

export interface Template {
  readonly id: string;
  readonly name: MessageDescriptor;
  readonly description: MessageDescriptor;
  readonly author: string;
  /** Arma el archivo (cada vez uno nuevo, con ids propios). */
  readonly build: () => OblicuaFile | Promise<OblicuaFile>;
}

export const TEMPLATES: readonly Template[] = [
  {
    id: 'app-movil',
    name: msg`App móvil`,
    description: msg`Tres pantallas para iPhone: bienvenida, inicio y perfil.`,
    author: 'Oblicua Studio',
    build: mobileApp,
  },
  {
    id: 'presentacion',
    name: msg`Presentación`,
    description: msg`Diapositivas 16:9 con portada, agenda y resultados.`,
    author: 'Oblicua Studio',
    build: presentation,
  },
  {
    id: 'redes',
    name: msg`Redes sociales`,
    description: msg`Publicación, historia y miniatura de YouTube.`,
    author: 'Oblicua Studio',
    build: social,
  },
  {
    id: 'landing',
    name: msg`Landing web`,
    description: msg`Página de producto para escritorio, lista para adaptar.`,
    author: 'Oblicua Studio',
    build: landing,
  },
  {
    id: 'demo',
    name: msg`Demostración`,
    description: msg`Un recorrido por lo que se puede hacer en Oblicua Canvas.`,
    author: 'Oblicua Studio',
    build: async () => {
      const { default: url } = await import(
        '@oblicua-canvas/format/fixtures/demo.ocanvas.json?url'
      );
      const result = parseOblicua((await (await fetch(url)).json()) as unknown);
      if (!result.ok) throw new Error('La demostración no es un archivo válido');
      return result.file;
    },
  },
];
