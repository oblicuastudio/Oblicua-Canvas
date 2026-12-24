import { builtin, pills } from './kit';

/** Wireframes: bloques grises para armar una pantalla en minutos. */
export const wireframes = builtin({
  id: 'wireframes',
  name: 'Wireframes',
  description: 'Arma el esqueleto de una pantalla con bloques listos, uno abajo del otro.',
  size: [300, 288],
  code: `
const INK = '#4a4553', SOFT = '#8d8798', FILL = '#e4e1ea', LINE = '#cbc6d4';
const HUG = { horizontal: 'hug', vertical: 'hug' }, WIDE = { horizontal: 'fixed', vertical: 'hug' };
const box = (parent, name, layout, props) => oblicua.create('frame', {
  name, width: 100, height: 40, fills: [], layout: { gap: 12, sizing: WIDE, ...layout },
  layoutChild: { horizontal: 'fill', vertical: 'fixed' }, ...props,
}, { parent });
const text = (parent, characters, size, weight, color, props) => oblicua.create('text', {
  name: characters.slice(0, 40), characters, style: { fontSize: size, fontWeight: weight }, fills: paint(color || INK), ...props,
}, { parent });
const long = { autoResize: 'height', width: 100, layoutChild: { horizontal: 'fill', vertical: 'fixed' } };
const button = (parent, characters, solid) => {
  const b = box(parent, 'Botón', { mode: 'horizontal', padding: { top: 12, right: 20, bottom: 12, left: 20 }, sizing: HUG },
    { layoutChild: { horizontal: 'fixed' }, cornerRadius: 8, fills: solid ? paint(INK) : [], strokes: paint(INK), strokeWeight: 1 });
  text(b.id, characters, 14, 600, solid ? '#ffffff' : INK);
};
const image = (parent, height) => oblicua.create('rectangle', {
  name: 'Imagen', width: 100, height, cornerRadius: 8, fills: paint(FILL), layoutChild: { horizontal: 'fill', vertical: 'fixed' },
}, { parent });
const field = (parent, name, height) => {
  const f = box(parent, name, { mode: 'vertical', gap: 6 });
  text(f.id, name, 13, 600);
  oblicua.create('rectangle', { name: 'Campo', width: 100, height, cornerRadius: 8, fills: paint(WHITE), strokes: paint(LINE), layoutChild: { horizontal: 'fill', vertical: 'fixed' } }, { parent: f.id });
};
const BLOCKS = {
  header: (root, phone) => {
    const bar = box(root, 'Encabezado', { mode: 'horizontal', primaryAlign: 'space-between', counterAlign: 'center', padding: { top: 20, right: 24, bottom: 20, left: 24 } });
    text(bar.id, 'Logo', 20, 700);
    const links = box(bar.id, 'Enlaces', { mode: 'horizontal', gap: 28, sizing: HUG }, { layoutChild: { horizontal: 'fixed' } });
    for (const name of phone ? ['Menú'] : ['Inicio', 'Servicios', 'Precios', 'Contacto']) text(links.id, name, 14, 500);
  },
  hero: (root, phone) => {
    const hero = box(root, 'Portada', { mode: phone ? 'vertical' : 'horizontal', gap: 32, counterAlign: phone ? 'start' : 'center', padding: { top: 48, right: 24, bottom: 48, left: 24 } });
    const copy = box(hero.id, 'Texto', { mode: 'vertical', gap: 16 });
    text(copy.id, 'Un título claro que dice qué ofreces', phone ? 30 : 44, 700, INK, long);
    text(copy.id, 'Una frase corta que explica el beneficio y anima a seguir.', 16, 400, SOFT, long);
    const actions = box(copy.id, 'Botones', { mode: 'horizontal', sizing: HUG }, { layoutChild: { horizontal: 'fixed' } });
    button(actions.id, 'Empezar', true);
    button(actions.id, 'Saber más', false);
    image(hero.id, phone ? 220 : 340);
  },
  cards: (root, phone) => {
    const row = box(root, 'Tarjetas', { mode: phone ? 'vertical' : 'horizontal', gap: 20, padding: { top: 32, right: 24, bottom: 32, left: 24 } });
    for (let i = 1; i <= 3; i++) {
      const card = box(row.id, 'Tarjeta ' + i, { mode: 'vertical', gap: 10, padding: { top: 14, right: 14, bottom: 18, left: 14 } }, { cornerRadius: 12, fills: paint(WHITE), strokes: paint(LINE) });
      image(card.id, 150);
      text(card.id, 'Título ' + i, 17, 700);
      text(card.id, 'Una descripción de una o dos líneas.', 14, 400, SOFT, long);
    }
  },
  form: (root, phone) => {
    const outer = box(root, 'Formulario', { mode: 'vertical', gap: 18, padding: { top: 32, right: 24, bottom: 32, left: 24 } });
    text(outer.id, 'Escríbenos', 26, 700);
    const row = box(outer.id, 'Fila', { mode: phone ? 'vertical' : 'horizontal', gap: 16 });
    field(row.id, 'Nombre', 44);
    field(row.id, 'Correo', 44);
    field(outer.id, 'Mensaje', 120);
    button(outer.id, 'Enviar', true);
  },
  pricing: (root, phone) => {
    const row = box(root, 'Precios', { mode: phone ? 'vertical' : 'horizontal', gap: 20, padding: { top: 32, right: 24, bottom: 32, left: 24 } });
    [['Básico', '$ 0'], ['Equipo', '$ 12'], ['Empresa', '$ 48']].forEach(([name, price], i) => {
      const card = box(row.id, name, { mode: 'vertical', gap: 14, padding: { top: 24, right: 22, bottom: 24, left: 22 } }, { cornerRadius: 12, fills: paint(i === 1 ? FILL : WHITE), strokes: paint(LINE) });
      text(card.id, name, 16, 600, SOFT);
      text(card.id, price, 34, 700);
      for (const item of ['Primera ventaja', 'Segunda ventaja', 'Tercera ventaja']) text(card.id, '✓  ' + item, 14, 400);
      button(card.id, 'Elegir', i === 1);
    });
  },
  footer: (root) => {
    const bar = box(root, 'Pie', { mode: 'horizontal', primaryAlign: 'space-between', counterAlign: 'center', padding: { top: 28, right: 24, bottom: 28, left: 24 } }, { fills: paint(FILL) });
    text(bar.id, 'Logo', 16, 700);
    text(bar.id, 'Privacidad   Términos   Ayuda', 13, 400, SOFT);
  },
};
let last;
oblicua.ui.onmessage = ({ block, size }) => {
  const build = BLOCKS[block];
  if (!build) return;
  const phone = size === 'phone';
  // El siguiente bloque va abajo, en el mismo wireframe.
  let root = last && oblicua.getNode(last);
  if (!root || root.width !== (phone ? 390 : 1200)) {
    const width = phone ? 390 : 1200;
    const at = placeFor(width, 700);
    root = oblicua.create('frame', { name: 'Wireframe', x: at.x, y: at.y, width, height: 100, fills: paint('#fbfafc'), layout: { mode: 'vertical', gap: 0, sizing: WIDE } });
    last = root.id;
  }
  build(root.id, phone);
  oblicua.setSelection([root.id]);
  oblicua.zoomToSelection();
};
`,
  html: `
${pills('size', 'Pantalla', [
  ['desktop', 'Computadora'],
  ['phone', 'Teléfono'],
])}
<p class="label">Agregar un bloque</p>
<div id="blocks" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
<button data-block="header">Encabezado</button><button data-block="hero">Portada</button>
<button data-block="cards">Tarjetas</button><button data-block="form">Formulario</button>
<button data-block="pricing">Precios</button><button data-block="footer">Pie</button>
</div>
<p style="margin:12px 0 0">Cada bloque se suma abajo del anterior.</p>
`,
  script: `
  for (const button of document.querySelectorAll('[data-block]')) button.onclick = () => send({ block: button.dataset.block, size: picked('size') });
`,
});

/** Patrones: fondos que se repiten, en un solo vector. */
export const patterns = builtin({
  id: 'patrones',
  name: 'Patrones',
  description: 'Fondos de puntos, rayas, cuadrícula, zigzag o cruces, en un solo vector.',
  size: [300, 326],
  code: `
const draw = (kind, width, height, step) => {
  const vertices = [], segments = [], loops = [];
  const line = (points) => {
    const first = vertices.length;
    points.forEach(([x, y], i) => {
      vertices.push({ x, y });
      if (i > 0) segments.push({ start: first + i - 1, end: first + i });
    });
  };
  const dot = (cx, cy, r) => {
    const first = vertices.length, k = r * 0.5523, loop = [];
    [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]].forEach(([x, y]) => vertices.push({ x, y }));
    [[k, 0, 0, -k], [0, k, k, 0], [-k, 0, 0, k], [0, -k, -k, 0]].forEach(([ax, ay, bx, by], i) => {
      loop.push(segments.length);
      segments.push({ start: first + i, end: first + ((i + 1) % 4), tangentStart: { x: ax, y: ay }, tangentEnd: { x: bx, y: by } });
    });
    loops.push(loop);
  };
  if (kind === 'dots') {
    let odd = false;
    for (let y = step / 2; y < height; y += step, odd = !odd) for (let x = odd ? step : step / 2; x < width; x += step) dot(x, y, step * 0.14);
  } else if (kind === 'lines') {
    for (let d = step; d < width + height; d += step) line([[Math.min(d, width), Math.max(0, d - width)], [Math.max(0, d - height), Math.min(d, height)]]);
  } else if (kind === 'grid') {
    for (let x = step; x < width; x += step) line([[x, 0], [x, height]]);
    for (let y = step; y < height; y += step) line([[0, y], [width, y]]);
  } else if (kind === 'zigzag') {
    for (let y = step; y < height; y += step) {
      const points = [];
      for (let x = 0, i = 0; x <= width; x += step / 2, i++) points.push([x, y - (i % 2 ? step / 2 : 0)]);
      line(points);
    }
  } else {
    const r = step * 0.16;
    for (let y = step / 2; y < height; y += step) for (let x = step / 2; x < width; x += step) { line([[x - r, y], [x + r, y]]); line([[x, y - r], [x, y + r]]); }
  }
  return { vertices, segments, regions: loops.length > 0 ? [{ windingRule: 'nonzero', loops }] : [] };
};
oblicua.ui.onmessage = (message) => {
  const color = isHex(message.color) ? message.color : '#8b2cf5';
  const [target] = oblicua.selection;
  const inside = target && target.type === 'frame' && !target.layout ? target : undefined;
  const [width, height] = inside ? [inside.width, inside.height] : [640, 400];
  // Con espacios muy chicos en un marco enorme serían miles de piezas.
  const least = Math.sqrt((width * height) / 1500);
  const step = Math.max(clampInt(message.step, 8, 200), Math.ceil(least));
  const network = draw(message.kind, width, height, step);
  if (network.vertices.length === 0) return oblicua.notify('Prueba con menos espacio', { error: true });
  const xs = network.vertices.map((v) => v.x), ys = network.vertices.map((v) => v.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  network.vertices = network.vertices.map((v) => ({ x: v.x - left, y: v.y - top }));
  const filled = network.regions.length > 0;
  let frame = inside;
  if (!frame) {
    const at = placeFor(width, height);
    frame = oblicua.create('frame', { name: 'Fondo con patrón', x: at.x, y: at.y, width, height, fills: paint(WHITE), clipsContent: true });
  }
  oblicua.create('vector', {
    name: 'Patrón', x: left, y: top, width: Math.max(1, Math.max(...xs) - left), height: Math.max(1, Math.max(...ys) - top), network,
    fills: filled ? paint(color) : [], strokes: filled ? [] : paint(color), strokeWeight: 1.5, strokeCap: 'round', strokeJoin: 'round',
    opacity: 0.6,
  }, { parent: frame.id, index: 0 });
  finish(frame.id, 'Patrón creado');
};
`,
  html: `
<p>Con un marco elegido, el patrón va adentro, de fondo.</p>
${pills('kind', 'Dibujo', [
  ['dots', 'Puntos'],
  ['lines', 'Rayas'],
  ['grid', 'Cuadrícula'],
  ['zigzag', 'Zigzag'],
  ['cross', 'Cruces'],
])}
<label class="line"><span class="label">Espacio</span><input id="step" type="number" min="8" max="200" value="28"></label>
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#8b2cf5"></label>
<button class="primary" id="create">Crear el patrón</button>
`,
  script: `
  $('create').onclick = () => send({ kind: picked('kind'), step: $('step').value, color: $('color').value });
`,
});

/** Avatares: personas dibujadas o iniciales, siempre distintas. */
export const avatars = builtin({
  id: 'avatares',
  name: 'Avatares',
  description: 'Caras dibujadas o iniciales de colores para tus perfiles y listas.',
  size: [280, 226],
  code: `
const any = (list) => list[Math.floor(Math.random() * list.length)];
const SKIN = ['#f6d3bd', '#eab893', '#d29a6c', '#a86f45', '#7a4a2c', '#5a3520'];
const HAIR = ['#1f1a1d', '#3c2a21', '#6b4226', '#a5652f', '#d9a45a', '#8c8a93', '#b5413a'];
const BACK = ['#ffd9cf', '#ffe8b8', '#d5f0d9', '#cfe6ff', '#e4d8ff', '#ffd6ea', '#cdf1ee'];
const CLOTHES = ['#8b2cf5', '#ff5f45', '#138a72', '#2f6bff', '#f2a71b', '#27222e', '#e0457b'];
const NAMES = ['AG', 'BM', 'CR', 'DL', 'EP', 'FS', 'GT', 'HN', 'IV', 'JC', 'KO', 'LB', 'MZ', 'NA', 'PR', 'SV', 'TD', 'VQ'];
const S = 96;
const shape = (parent, type, name, x, y, width, height, color, more) =>
  oblicua.create(type, { name, x, y, width, height, fills: paint(color), ...more }, { parent });
const face = (id) => {
  const skin = any(SKIN), hair = any(HAIR), style = Math.floor(Math.random() * 4);
  if (style === 0) shape(id, 'rectangle', 'Pelo atrás', 24, 22, 48, 56, hair, { cornerRadius: 24 });
  shape(id, 'ellipse', 'Ropa', 14, 70, 68, 52, any(CLOTHES));
  shape(id, 'rectangle', 'Cuello', 41, 58, 14, 20, skin, { cornerRadius: 7 });
  shape(id, 'ellipse', 'Cara', 30, 26, 36, 42, skin);
  if (style === 1) shape(id, 'ellipse', 'Rodete', 38, 8, 20, 20, hair);
  if (style !== 3) shape(id, 'rectangle', 'Pelo', 28, 20, 40, 18, hair, { cornerRadius: style === 2 ? [9, 9, 3, 3] : [20, 20, 6, 6] });
  shape(id, 'ellipse', 'Ojo', 39, 45, 4, 5, '#231c2e');
  shape(id, 'ellipse', 'Ojo', 53, 45, 4, 5, '#231c2e');
  shape(id, 'rectangle', 'Boca', 43, 57, 10, 3, '#b4483f', { cornerRadius: 2 });
  if (style === 3) shape(id, 'rectangle', 'Gorro', 27, 16, 42, 20, any(CLOTHES), { cornerRadius: [20, 20, 4, 4] });
};
oblicua.ui.onmessage = (message) => {
  const count = clampInt(message.count, 1, 24);
  const columns = Math.min(6, count), rows = Math.ceil(count / columns);
  const width = columns * (S + 16) - 16, height = rows * (S + 16) - 16;
  const at = placeFor(width, height);
  const group = oblicua.create('frame', { name: 'Avatares', x: at.x, y: at.y, width, height, fills: [], layout: { mode: 'horizontal', wrap: true, gap: 16, counterGap: 16, sizing: { horizontal: 'fixed', vertical: 'hug' } } });
  for (let i = 0; i < count; i++) {
    const back = any(message.kind === 'letters' ? CLOTHES : BACK);
    const avatar = oblicua.create('frame', { name: 'Avatar ' + (i + 1), width: S, height: S, cornerRadius: S / 2, clipsContent: true, fills: paint(back) }, { parent: group.id });
    if (message.kind === 'letters') {
      label(avatar.id, any(NAMES), { x: 0, y: 0, width: S, height: S }, { fontSize: 34, fontWeight: 700, textAlign: 'center', verticalAlign: 'center' }, inkOn(hexColor(back)));
    } else face(avatar.id);
  }
  finish(group.id, count === 1 ? 'Avatar creado' : count + ' avatares creados');
};
`,
  html: `
${pills('kind', 'Estilo', [
  ['faces', 'Caras'],
  ['letters', 'Iniciales'],
])}
<label class="line"><span class="label">Cantidad</span><input id="count" type="number" min="1" max="24" value="6"></label>
<button class="primary" id="create">Crear avatares</button>
<p style="margin:12px 0 0">Son dibujos al azar: no son personas reales.</p>
`,
  script: `
  $('create').onclick = () => send({ kind: picked('kind'), count: $('count').value });
`,
});

/** Botones: un juego completo, con auto-layout. */
export const buttonSet = builtin({
  id: 'botones',
  name: 'Botones',
  description: 'Un juego de botones en tres tamaños y tres estilos, que crecen con su texto.',
  size: [300, 264],
  code: `
oblicua.ui.onmessage = (message) => {
  const color = isHex(message.color) ? message.color : '#8b2cf5';
  const text = String(message.text || '').trim().slice(0, 60) || 'Continuar';
  const radius = { square: 4, soft: 10, round: 999 }[message.shape] ?? 10;
  const base = hexColor(color);
  const tint = { r: 1 - (1 - base.r) * 0.14, g: 1 - (1 - base.g) * 0.14, b: 1 - (1 - base.b) * 0.14, a: 1 };
  // Sobre blanco, un color muy claro no se lee: el texto se oscurece.
  let ink = base;
  for (let i = 0; i < 20 && contrast(ink, tint) < 4.5; i++) ink = { r: ink.r * 0.88, g: ink.g * 0.88, b: ink.b * 0.88, a: 1 };
  const HUG = { horizontal: 'hug', vertical: 'hug' };
  const at = placeFor(560, 300);
  const board = oblicua.create('frame', { name: 'Botones', x: at.x, y: at.y, width: 560, height: 300, cornerRadius: 16, fills: paint(WHITE), layout: { mode: 'vertical', gap: 24, padding: { top: 32, right: 32, bottom: 32, left: 32 }, sizing: HUG } });
  for (const [name, fills, strokes, letter] of [
    ['Principal', paint(base), [], inkOn(base)],
    ['Secundario', paint(tint), [], ink],
    ['Contorno', [], paint(ink), ink],
  ]) {
    const row = oblicua.create('frame', { name, width: 100, height: 48, fills: [], layout: { mode: 'horizontal', gap: 16, counterAlign: 'center', sizing: HUG } }, { parent: board.id });
    for (const [size, font, y, x] of [['Grande', 17, 15, 28], ['Mediano', 15, 11, 22], ['Chico', 13, 7, 16]]) {
      const button = oblicua.create('frame', {
        name: name + ' ' + size.toLowerCase(), width: 100, height: 40, cornerRadius: radius, fills, strokes, strokeWeight: 1.5, strokeAlign: 'inside',
        layout: { mode: 'horizontal', gap: 8, primaryAlign: 'center', counterAlign: 'center', padding: { top: y, bottom: y, left: x, right: x }, sizing: HUG },
      }, { parent: row.id });
      oblicua.create('text', { name: text, characters: text, style: { fontSize: font, fontWeight: 600 }, fills: paint(letter) }, { parent: button.id });
    }
  }
  finish(board.id, '9 botones creados');
};
`,
  html: `
<label class="field"><span class="label">Texto</span><input id="text" type="text" maxlength="60" value="Continuar"></label>
${pills('shape', 'Esquinas', [
  ['soft', 'Suaves'],
  ['round', 'Redondas'],
  ['square', 'Rectas'],
])}
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#8b2cf5"></label>
<button class="primary" id="create">Crear los botones</button>
`,
  script: `
  $('create').onclick = () => send({ text: $('text').value, shape: picked('shape'), color: $('color').value });
`,
});

/** Modo oscuro: una copia de la pantalla con los colores dados vuelta. */
export const darkMode = builtin({
  id: 'modo-oscuro',
  name: 'Modo oscuro',
  description: 'Crea la versión oscura (o clara) de una pantalla, abajo de la original.',
  size: [280, 146],
  code: `
const toHsl = ({ r, g, b }) => {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h, s, l];
};
const toRgb = ([h, s, l], a) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6];
  return { r: r + m, g: g + m, b: b + m, a };
};
/* Se da vuelta la claridad; los colores vivos (la marca) quedan como están. */
const chroma = (color) => Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b);
const vivid = (color) => { const l = toHsl(color)[2]; return chroma(color) > 0.35 && l > 0.2 && l < 0.8; };
const flip = (color) => {
  if (vivid(color)) return color;
  const [h, , l] = toHsl(color);
  // Ni negro ni blanco puros: cansan la vista.
  return toRgb([h, Math.min(0.3, chroma(color) * 1.6), 0.07 + (1 - l) * 0.89], color.a);
};
const repaint = (paints) => paints.map((p) => p.type === 'solid' ? { ...p, color: flip(p.color) } : p.stops ? { ...p, stops: p.stops.map((s) => ({ ...s, color: flip(s.color) })) } : p);
oblicua.ui.onmessage = () => {
  const frames = oblicua.selection.filter((node) => node.size);
  if (frames.length === 0) return oblicua.notify('Primero elige una pantalla', { error: true });
  if (frames.length > 10) return oblicua.notify('Elige hasta 10 pantallas', { error: true });
  const boxes = frames.map((node) => oblicua.getBounds(node.id)).filter(Boolean);
  // Las copias van abajo de todas, en el mismo orden.
  const drop = Math.max(...boxes.map((b) => b.y + b.height)) - Math.min(...boxes.map((b) => b.y)) + 100;
  const made = [];
  for (const frame of frames) {
    const [copy] = oblicua.duplicate(frame.id);
    const m = copy.transform;
    oblicua.update(copy.id, { name: frame.name + ' · oscuro', transform: [m[0], m[1], m[2], m[3], m[4], m[5] + drop] });
    const nodes = [copy, ...oblicua.findAll(undefined, copy.id)].map((node, order) => ({ node, order, box: oblicua.getBounds(node.id) }));
    const surfaces = nodes.filter(({ node, box }) => box && node.type !== 'text' && node.fills && node.fills.some((p) => p.type === 'solid' && p.visible !== false));
    /* Lo que va sobre un color vivo (el texto de un botón) se lee igual que antes: queda como está. */
    const onVivid = ({ order, box }) => {
      if (!box) return false;
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      let behind;
      for (const other of surfaces) {
        if (other.order >= order) break;
        if (x > other.box.x && x < other.box.x + other.box.width && y > other.box.y && y < other.box.y + other.box.height) behind = other.node;
      }
      return behind !== undefined && behind.fills.some((p) => p.type === 'solid' && vivid(p.color));
    };
    const kept = new Set(nodes.filter(onVivid).map(({ node }) => node.id));
    for (const { node } of nodes) {
      if (kept.has(node.id)) continue;
      const change = {};
      if (node.fills && node.fills.length) change.fills = repaint(node.fills);
      if (node.strokes && node.strokes.length) change.strokes = repaint(node.strokes);
      if (Object.keys(change).length > 0) oblicua.update(node.id, change);
    }
    made.push(copy.id);
  }
  oblicua.setSelection(made);
  oblicua.zoomToSelection();
  oblicua.notify(made.length === 1 ? 'Versión creada abajo' : made.length + ' versiones creadas abajo');
};
`,
  html: `
<p>Elige una o más pantallas. Se crea una copia con lo claro oscuro y lo oscuro claro; los colores vivos y las fotos quedan igual.</p>
<button class="primary" id="create">Crear la versión</button>
`,
  script: `
  $('create').onclick = () => send({ type: 'create' });
`,
});

/** Medidas: cotas para explicar un diseño. */
export const redlines = builtin({
  id: 'medidas',
  name: 'Medidas',
  description: 'Dibuja las medidas de una capa o la distancia entre dos, para explicar un diseño.',
  size: [280, 222],
  code: `
const round = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
oblicua.ui.onmessage = (message) => {
  const color = isHex(message.color) ? message.color : '#ff3d71';
  const boxes = oblicua.selection.map((node) => oblicua.getBounds(node.id)).filter(Boolean);
  if (boxes.length === 0) return oblicua.notify('Primero elige una capa', { error: true });
  const ids = [];
  /* Una línea con topes y su número. */
  const measure = (x1, y1, x2, y2, value) => {
    const flat = y1 === y2, tick = 5;
    const points = flat
      ? [[x1, y1], [x2, y2], [x1, y1 - tick], [x1, y1 + tick], [x2, y2 - tick], [x2, y2 + tick]]
      : [[x1, y1], [x2, y2], [x1 - tick, y1], [x1 + tick, y1], [x2 - tick, y2], [x2 + tick, y2]];
    const left = Math.min(...points.map((p) => p[0])), top = Math.min(...points.map((p) => p[1]));
    ids.push(oblicua.create('vector', {
      name: 'Línea', x: left, y: top, width: Math.max(1, Math.max(...points.map((p) => p[0])) - left), height: Math.max(1, Math.max(...points.map((p) => p[1])) - top),
      network: { vertices: points.map(([x, y]) => ({ x: x - left, y: y - top })), segments: [{ start: 0, end: 1 }, { start: 2, end: 3 }, { start: 4, end: 5 }], regions: [] },
      fills: [], strokes: paint(color), strokeWeight: 1.5,
    }).id);
    const text = round(value), width = text.length * 8 + 14, height = 20;
    const tag = oblicua.create('frame', {
      name: text, x: (x1 + x2) / 2 - (flat ? width / 2 : -8), y: (y1 + y2) / 2 - (flat ? -8 : height / 2), width, height, cornerRadius: 5, fills: paint(color),
    });
    label(tag.id, text, { x: 0, y: 0, width, height }, { fontSize: 12, fontWeight: 700, textAlign: 'center', verticalAlign: 'center' }, inkOn(hexColor(color)));
    ids.push(tag.id);
  };
  if (message.kind === 'distance') {
    if (boxes.length !== 2) return oblicua.notify('Elige dos capas para medir la distancia', { error: true });
    const middle = (a1, a2, b1, b2) => (Math.max(a1, b1) + Math.min(a2, b2)) / 2;
    const [a, b] = boxes[0].x <= boxes[1].x ? boxes : [boxes[1], boxes[0]];
    const gapX = b.x - (a.x + a.width);
    if (gapX > 0) { const y = middle(a.y, a.y + a.height, b.y, b.y + b.height); measure(a.x + a.width, y, b.x, y, gapX); }
    const [c, d] = boxes[0].y <= boxes[1].y ? boxes : [boxes[1], boxes[0]];
    const gapY = d.y - (c.y + c.height);
    if (gapY > 0) { const x = middle(c.x, c.x + c.width, d.x, d.x + d.width); measure(x, c.y + c.height, x, d.y, gapY); }
    if (ids.length === 0) return oblicua.notify('Esas capas se tocan: no hay distancia', { error: true });
  } else {
    if (boxes.length > 30) return oblicua.notify('Elige hasta 30 capas', { error: true });
    for (const b of boxes) {
      measure(b.x, b.y + b.height + 14, b.x + b.width, b.y + b.height + 14, b.width);
      measure(b.x + b.width + 14, b.y, b.x + b.width + 14, b.y + b.height, b.height);
    }
  }
  const group = oblicua.group(ids, 'Medidas');
  oblicua.setSelection([group.id]);
  oblicua.notify('Medidas agregadas');
};
`,
  html: `
${pills('kind', 'Qué medir', [
  ['size', 'Ancho y alto'],
  ['distance', 'Distancia'],
])}
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#ff3d71"></label>
<button class="primary" id="create">Agregar medidas</button>
<p style="margin:12px 0 0">Para la distancia, elige dos capas.</p>
`,
  script: `
  $('create').onclick = () => send({ kind: picked('kind'), color: $('color').value });
`,
});

/** Confeti: formas al azar para festejar. */
export const confetti = builtin({
  id: 'confeti',
  name: 'Confeti',
  description: 'Llena un marco con papelitos de colores, distintos cada vez.',
  size: [280, 196],
  code: `
const PALETTES = {
  party: ['#8b2cf5', '#ff5fa2', '#ffc14d', '#2fd0c8', '#3d7bff', '#ff6f45'],
  soft: ['#d8c4ff', '#ffd0e2', '#ffe9b8', '#c4f1e4', '#cfe0ff'],
  gold: ['#8a5a00', '#c98f1b', '#f2c44c', '#ffe9a8', '#fff6dc'],
};
oblicua.ui.onmessage = (message) => {
  const count = clampInt(message.count, 5, 200), colors = PALETTES[message.palette] || PALETTES.party;
  const [target] = oblicua.selection;
  const inside = target && target.type === 'frame' && !target.layout ? target : undefined;
  let parent = inside;
  if (!parent) {
    const at = placeFor(800, 500);
    parent = oblicua.create('frame', { name: 'Fiesta', x: at.x, y: at.y, width: 800, height: 500, cornerRadius: 16, clipsContent: true, fills: paint(WHITE) });
  }
  const unit = Math.max(6, Math.min(parent.width, parent.height) / 40), ids = [];
  for (let i = 0; i < count; i++) {
    const kind = Math.random(), size = unit * (0.6 + Math.random());
    const a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const type = kind < 0.6 ? 'rectangle' : kind < 0.85 ? 'ellipse' : 'star';
    const height = type === 'rectangle' ? size * (0.35 + Math.random() * 0.4) : size;
    ids.push(oblicua.create(type, {
      name: 'Papelito', width: size, height, transform: [c, s, -s, c, Math.random() * parent.width, Math.random() * parent.height],
      fills: paint(colors[Math.floor(Math.random() * colors.length)]), ...(type === 'rectangle' ? { cornerRadius: size * 0.1 } : {}),
    }, { parent: parent.id }).id);
  }
  oblicua.group(ids, 'Confeti');
  finish(parent.id, '¡Listo!');
};
`,
  html: `
${pills('palette', 'Colores', [
  ['party', 'Fiesta'],
  ['soft', 'Suaves'],
  ['gold', 'Dorados'],
])}
<label class="line"><span class="label">Cantidad</span><input id="count" type="number" min="5" max="200" value="80"></label>
<button class="primary" id="create">Tirar confeti</button>
`,
  script: `
  $('create').onclick = () => send({ palette: picked('palette'), count: $('count').value });
`,
});

/** Cambiar letras: reemplaza una familia por otra en toda la página. */
export const replaceFonts = builtin({
  id: 'cambiar-letras',
  name: 'Cambiar letras',
  description: 'Muestra las letras que usa la página y cambia una por otra en todos los textos.',
  size: [300, 322],
  code: `
const familiesOf = (node) => [node.style.fontFamily, ...(node.styleRuns || []).map((run) => run.style && run.style.fontFamily)].filter(Boolean);
const scan = () => {
  const count = new Map();
  for (const node of oblicua.findAll({ type: 'text' })) for (const family of new Set(familiesOf(node))) count.set(family, (count.get(family) || 0) + 1);
  oblicua.ui.postMessage({ fonts: [...count].sort((a, b) => b[1] - a[1]).map(([name, total]) => ({ name, total })) });
};
scan();
oblicua.ui.onmessage = ({ from, to }) => {
  const family = String(to || '').trim().slice(0, 80);
  if (!from) return oblicua.notify('Elige la letra que quieres cambiar', { error: true });
  if (!family) return oblicua.notify('Escribe el nombre de la letra nueva', { error: true });
  let total = 0;
  for (const node of oblicua.findAll({ type: 'text' })) {
    if (node.locked || !familiesOf(node).includes(from)) continue;
    const swap = (style) => (style && style.fontFamily === from ? { ...style, fontFamily: family } : style);
    oblicua.update(node.id, { style: swap(node.style), styleRuns: (node.styleRuns || []).map((run) => ({ ...run, style: swap(run.style) })) });
    total++;
  }
  oblicua.notify(total === 1 ? '1 texto cambiado' : total + ' textos cambiados');
  scan();
};
`,
  html: `
<span class="label">Letras en la página</span>
<div id="fonts" class="pills" role="radiogroup" aria-label="Letras en la página" style="align-content:flex-start;height:140px;overflow:auto;margin-bottom:12px"></div>
<label class="field"><span class="label">Cambiar por (cualquiera de Google Fonts)</span><input id="to" type="text" value="Inter" list="known" maxlength="80"></label>
<datalist id="known"><option>Inter</option><option>Poppins</option><option>Montserrat</option><option>Roboto</option><option>DM Sans</option><option>Playfair Display</option><option>Lora</option><option>Space Grotesk</option></datalist>
<button class="primary" id="apply" disabled>Cambiar</button>
`,
  script: `
  receive(({ fonts }) => {
    $('apply').disabled = fonts.length === 0;
    $('fonts').replaceChildren(...(fonts.length ? fonts.map(({ name, total }, i) => {
      const item = document.createElement('label'), radio = document.createElement('input'), text = document.createElement('span');
      Object.assign(radio, { type: 'radio', name: 'from', value: name, checked: i === 0 });
      text.textContent = name + ' · ' + total;
      item.append(radio, text);
      return item;
    }) : ['La página no tiene textos.']));
  });
  $('apply').onclick = () => send({ from: picked('from'), to: $('to').value });
`,
});
