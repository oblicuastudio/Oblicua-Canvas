import { builtin, pills } from './kit';

/** Sombras suaves: varias capas de sombra que juntas parecen luz de verdad. */
export const softShadows = builtin({
  id: 'sombras-suaves',
  name: 'Sombras suaves',
  description: 'Sombras de varias capas, más naturales que una sola.',
  size: [300, 350],
  code: `
oblicua.ui.onmessage = (message) => {
  const nodes = oblicua.selection;
  if (nodes.length === 0) return oblicua.notify('Primero elige las capas', { error: true });
  const layers = Array.isArray(message.layers) ? message.layers.slice(0, 8) : [];
  const color = isHex(message.color) ? hexColor(message.color) : BLACK;
  const shadows = layers.map((layer) => ({
    type: 'drop-shadow', color: { ...color, a: Math.min(1, Math.max(0, Number(layer.alpha) || 0)) },
    offset: { x: 0, y: Number(layer.y) || 0 }, radius: Math.max(0, Number(layer.blur) || 0), spread: 0,
  }));
  for (const node of nodes) {
    // Se cambian las sombras; los desenfoques y las sombras interiores quedan.
    const others = (node.effects || []).filter((effect) => effect.type !== 'drop-shadow');
    oblicua.update(node.id, { effects: [...shadows, ...others] });
  }
  oblicua.notify(shadows.length === 0 ? 'Sombra quitada' : nodes.length === 1 ? 'Sombra puesta' : 'Sombra puesta en ' + nodes.length + ' capas');
};
`,
  html: `
<div aria-hidden="true" style="display:grid;place-items:center;height:150px;margin-bottom:14px;border-radius:10px;background:#f4f2f7"><div id="sample" style="width:110px;height:76px;border-radius:12px;background:#fff"></div></div>
<label class="line"><span class="label">Altura</span><input id="height" type="range" min="2" max="100" value="30" style="accent-color:#8b2cf5"></label>
<label class="line"><span class="label">Fuerza</span><input id="force" type="range" min="2" max="60" value="22" style="accent-color:#8b2cf5"></label>
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#1a1030"></label>
<div style="display:flex;gap:8px"><button id="clear" style="flex:1">Quitar</button><button class="primary" id="apply" style="flex:1">Poner</button></div>
`,
  script: `
  const layers = () => {
    const height = Number($('height').value), force = Number($('force').value) / 100, count = 5;
    return Array.from({ length: count }, (_, i) => {
      const t = Math.pow((i + 1) / count, 2);
      return { y: Math.round(height * t * 10) / 10, blur: Math.round(height * 1.6 * t * 10) / 10, alpha: Math.round((force / count) * (0.6 + t * 0.8) * 1000) / 1000 };
    });
  };
  const draw = () => {
    const c = $('color').value, rgb = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(' ');
    $('sample').style.boxShadow = layers().map((l) => '0 ' + l.y + 'px ' + l.blur + 'px rgb(' + rgb + ' / ' + l.alpha + ')').join(', ');
  };
  for (const input of document.querySelectorAll('input')) input.oninput = draw;
  draw();
  $('apply').onclick = () => send({ layers: layers(), color: $('color').value });
  $('clear').onclick = () => send({ layers: [] });
`,
});

/** Degradados listos para usar. */
export const gradients = builtin({
  id: 'degradados',
  name: 'Degradados',
  description: 'Degradados listos: un clic los pone en lo elegido.',
  size: [300, 414],
  code: `
/* Con la identidad va de izquierda a derecha; en diagonal se estira para llegar a las esquinas. */
const turned = (degrees) => {
  const a = (degrees * Math.PI) / 180, k = degrees % 90 === 0 ? 1 : Math.SQRT2;
  const c = Math.round(Math.cos(a) * k * 1e6) / 1e6, s = Math.round(Math.sin(a) * k * 1e6) / 1e6;
  return [c, s, -s, c, 0.5 - c * 0.5 + s * 0.5, 0.5 - s * 0.5 - c * 0.5];
};
oblicua.ui.onmessage = (message) => {
  const colors = Array.isArray(message.colors) ? message.colors.filter(isHex).slice(0, 5) : [];
  if (colors.length < 2) return;
  const radial = message.direction === 'radial';
  const fills = [{
    type: radial ? 'radial-gradient' : 'linear-gradient',
    stops: colors.map((hex, i) => ({ position: i / (colors.length - 1), color: hexColor(hex) })),
    ...(radial ? {} : { transform: turned({ right: 0, down: 90, diagonal: 45 }[message.direction] ?? 0) }),
  }];
  const nodes = oblicua.selection.filter((node) => node.fills !== undefined);
  if (nodes.length > 0) {
    for (const node of nodes) oblicua.update(node.id, { fills });
    return;
  }
  const at = placeFor(320, 200);
  const box = oblicua.create('rectangle', { name: 'Degradado', x: at.x, y: at.y, width: 320, height: 200, cornerRadius: 16, fills });
  oblicua.setSelection([box.id]);
  oblicua.zoomToSelection();
};
`,
  html: `
<style>
  #list { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  #list button { height: 48px; padding: 0; }
</style>
${pills('direction', 'Dirección', [
  ['diagonal', 'Diagonal'],
  ['right', 'Al costado'],
  ['down', 'Abajo'],
  ['radial', 'Circular'],
])}
<div id="list" role="group" aria-label="Degradados"></div>
`,
  script: `
  const all = [
    ['Violeta','#8b2cf5','#ff5fa2'],['Amanecer','#ff8a5c','#ffd36e'],['Mar','#0f6fff','#35e0c8'],['Menta','#13b39a','#c9f7a5'],
    ['Noche','#141432','#5b3fd6'],['Durazno','#ffb199','#ff5c8a'],['Bosque','#0d4f3c','#79c267'],['Cielo','#8fd3ff','#e6f4ff'],
    ['Lava','#7a0b2e','#ff4d2e','#ffc14d'],['Aurora','#1fe0b3','#3d7bff','#a14bff'],['Arena','#d9b48f','#f8ecdc'],['Uva','#3b0f70','#b14aed'],
    ['Lima','#d6ff4b','#36d67a'],['Hielo','#c4d3ff','#f0e6ff'],['Atardecer','#2b1a6b','#e0457b','#ffb35c'],['Grafito','#1c1c22','#5a5a68'],
    ['Coral','#ff6f61','#ffc3a0'],['Laguna','#00505c','#2fd0c8'],['Caramelo','#ff9ae0','#9ad4ff'],['Oro','#8a5a00','#ffdf7e'],
  ];
  const css = (colors) => {
    const direction = picked('direction');
    return (direction === 'radial' ? 'radial-gradient(closest-side, ' : 'linear-gradient(' + { diagonal: 'to bottom right', right: 'to right', down: 'to bottom' }[direction] + ', ') + colors.join(', ') + ')';
  };
  const buttons = all.map(([name, ...colors]) => {
    const button = document.createElement('button');
    button.title = name;
    button.setAttribute('aria-label', name);
    button.onclick = () => send({ colors, direction: picked('direction') });
    $('list').append(button);
    return () => { button.style.background = css(colors); };
  });
  const draw = () => buttons.forEach((paint) => paint());
  for (const radio of document.querySelectorAll('input')) radio.onchange = draw;
  draw();
`,
});

/** Escala tipográfica: tamaños que guardan una proporción. */
export const typeScale = builtin({
  id: 'escala-tipografica',
  name: 'Escala tipográfica',
  description: 'Calcula tamaños de texto con una proporción y los deja listos en una guía.',
  size: [300, 296],
  code: `
const LEVELS = [['Título 1', 5], ['Título 2', 4], ['Título 3', 3], ['Título 4', 2], ['Subtítulo', 1], ['Cuerpo', 0], ['Leyenda', -1]];
oblicua.ui.onmessage = (message) => {
  const base = Math.min(40, Math.max(8, Number(message.base) || 16));
  const ratio = Math.min(2, Math.max(1.05, Number(message.ratio) || 1.25));
  const model = selectedTexts()[0];
  const fontFamily = (model && model.style.fontFamily) || 'Manrope';
  const sizes = LEVELS.map(([name, step]) => ({ name, step, size: Math.max(8, Math.round(base * Math.pow(ratio, step))) }));
  const width = Math.max(560, Math.round(sizes[0].size * 8.5) + 200);
  const rowHeight = (size) => Math.round(size * 1.3) + 24;
  const height = sizes.reduce((sum, item) => sum + rowHeight(item.size), 0) + 48;
  const at = placeFor(width, height);
  const frame = oblicua.create('frame', { name: 'Escala tipográfica', x: at.x, y: at.y, width, height, cornerRadius: 16, fills: paint(WHITE) });
  let y = 24;
  for (const { name, step, size } of sizes) {
    const h = rowHeight(size);
    label(frame.id, size + ' px', { x: 32, y, width: 80, height: h }, { fontSize: 13, verticalAlign: 'center' }, '#6f6679');
    label(frame.id, name, { x: 128, y, width: width - 152, height: h }, { fontFamily, fontSize: size, fontWeight: step > 0 ? 700 : 400, verticalAlign: 'center' }, '#231c2e');
    y += h;
  }
  finish(frame.id, 'Escala creada con ' + fontFamily);
};
`,
  html: `
<p>Usa la letra del texto elegido, si hay uno.</p>
<label class="line"><span class="label">Cuerpo (px)</span><input id="base" type="number" min="8" max="40" value="16"></label>
${pills('ratio', 'Proporción', [
  ['1.2', '1,2 · Suave'],
  ['1.25', '1,25 · Media'],
  ['1.333', '1,33 · Marcada'],
  ['1.5', '1,5 · Fuerte'],
  ['1.618', '1,62 · Áurea'],
])}
<button class="primary" id="create">Crear la escala</button>
`,
  script: `
  $('create').onclick = () => send({ base: $('base').value, ratio: picked('ratio') });
`,
});

/** Isométrico: inclina una capa como si fuera la cara de un cubo. */
export const isometric = builtin({
  id: 'isometrico',
  name: 'Isométrico',
  description: 'Inclina pantallas e ilustraciones como las caras de un cubo.',
  size: [280, 226],
  code: `
const K = Math.cos(Math.PI / 6);
const FACES = { top: [K, 0.5, -K, 0.5], left: [K, 0.5, 0, 1], right: [K, -0.5, 0, 1], flat: [1, 0, 0, 1] };
oblicua.ui.onmessage = (message) => {
  const face = FACES[message.face];
  const nodes = oblicua.selection.filter((node) => node.transform && node.size);
  if (!face) return;
  if (nodes.length === 0) return oblicua.notify('Elige un marco, una forma o una imagen', { error: true });
  for (const { id, transform: m, width: w, height: h } of nodes) {
    // El centro se queda donde estaba.
    const cx = (m[0] * w + m[2] * h) / 2 + m[4], cy = (m[1] * w + m[3] * h) / 2 + m[5];
    const [a, b, c, d] = face;
    oblicua.update(id, { transform: [a, b, c, d, cx - (a * w + c * h) / 2, cy - (b * w + d * h) / 2] });
  }
};
`,
  html: `
<style>
  .faces { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 10px; }
  .faces button { display: grid; justify-items: center; gap: 6px; padding: 12px 4px 9px; }
  svg { width: 46px; height: 50px; fill: #3a3146; stroke: #1e1926; stroke-width: 1.5; }
  svg .on { fill: #a85cff; }
</style>
<p>Elige un marco, una forma o una imagen y toca la cara.</p>
<div class="faces">
<button data-face="left"><svg viewBox="0 0 46 50" aria-hidden="true"><path d="M23 2 43 13.5 23 25 3 13.5Z"/><path class="on" d="M3 13.5 23 25V48L3 36.5Z"/><path d="M43 13.5 23 25V48L43 36.5Z"/></svg>Izquierda</button>
<button data-face="top"><svg viewBox="0 0 46 50" aria-hidden="true"><path class="on" d="M23 2 43 13.5 23 25 3 13.5Z"/><path d="M3 13.5 23 25V48L3 36.5Z"/><path d="M43 13.5 23 25V48L43 36.5Z"/></svg>Arriba</button>
<button data-face="right"><svg viewBox="0 0 46 50" aria-hidden="true"><path d="M23 2 43 13.5 23 25 3 13.5Z"/><path d="M3 13.5 23 25V48L3 36.5Z"/><path class="on" d="M43 13.5 23 25V48L43 36.5Z"/></svg>Derecha</button>
</div>
<button data-face="flat" style="width:100%">Volver a plano</button>
`,
  script: `
  for (const button of document.querySelectorAll('button')) button.onclick = () => send({ face: button.dataset.face });
`,
});

/** Maqueta: un teléfono, una tablet, una notebook o un navegador alrededor de la pantalla. */
export const deviceMockup = builtin({
  id: 'maqueta',
  name: 'Maqueta de dispositivo',
  description: 'Pone tu pantalla dentro de un teléfono, tablet, notebook o navegador.',
  size: [300, 194],
  code: `
const EMPTY = { phone: [390, 844], tablet: [820, 1180], laptop: [1440, 900], browser: [1440, 900] };
const NAMES = { phone: 'Teléfono', tablet: 'Tablet', laptop: 'Notebook', browser: 'Navegador' };
const DARK = '#17141c', EDGE = '#3d3747';
oblicua.ui.onmessage = (message) => {
  const device = message.device;
  if (!NAMES[device]) return;
  const picked = oblicua.selection.filter((node) => node.size);
  if (picked.length > 1) return oblicua.notify('Elige una sola pantalla', { error: true });
  const [design] = picked;
  const [w, h] = design ? [design.width, design.height] : EMPTY[device];
  const u = Math.max(w, h) / 100;
  // Borde (arriba, a los costados, abajo) y esquinas, en proporción a la pantalla.
  const shape = {
    phone: { top: u * 1.5, side: u * 1.5, bottom: u * 1.5, radius: u * 6.4, inner: u * 5 },
    tablet: { top: u * 2.4, side: u * 2.4, bottom: u * 2.4, radius: u * 4, inner: u * 1.8 },
    laptop: { top: u * 1.8, side: u * 1.5, bottom: u * 1.8, radius: u * 1.8, inner: u * 0.5 },
    browser: { top: u * 3.6, side: 0, bottom: 0, radius: u * 0.9, inner: 0 },
  }[device];
  const bodyWidth = w + shape.side * 2, bodyHeight = h + shape.top + shape.bottom;
  const overhang = device === 'laptop' ? bodyWidth * 0.09 : 0, base = device === 'laptop' ? u * 2.4 : 0;
  const width = bodyWidth + overhang * 2, height = bodyHeight + base;
  const at = placeFor(width, height);
  // Solo la notebook lleva un marco que la envuelve, por la base; en el resto, el cuerpo es la
  // maqueta: así un relleno o una sombra siguen su forma.
  const wrapped = device === 'laptop';
  const frame = wrapped && oblicua.create('frame', { name: NAMES[device], x: at.x, y: at.y, width, height, fills: [], clipsContent: false });
  const inside = wrapped ? { parent: frame.id } : undefined;
  const body = oblicua.create('frame', {
    name: wrapped ? 'Cuerpo' : NAMES[device], x: wrapped ? overhang : at.x, y: wrapped ? 0 : at.y, width: bodyWidth, height: bodyHeight, cornerRadius: shape.radius,
    fills: paint(device === 'browser' ? '#e9e6ee' : DARK), strokes: paint(device === 'browser' ? '#cfc9d8' : EDGE), strokeWeight: Math.max(1, u * 0.12), strokeAlign: 'inside',
    clipsContent: device === 'browser',
  }, inside);
  const screen = oblicua.create('frame', {
    name: 'Pantalla', x: shape.side, y: shape.top, width: w, height: h, cornerRadius: shape.inner, fills: paint(WHITE), clipsContent: true,
  }, { parent: body.id });
  if (design) {
    const [copy] = oblicua.duplicate(design.id);
    oblicua.move(copy.id, screen.id);
    oblicua.update(copy.id, { transform: [1, 0, 0, 1, 0, 0] });
  }
  const dot = (parent, name, cx, cy, r, color) => oblicua.create('ellipse', { name, x: cx - r, y: cy - r, width: r * 2, height: r * 2, fills: paint(color) }, { parent });
  if (device === 'phone') dot(body.id, 'Cámara', bodyWidth / 2, shape.top + u * 2, u * 0.95, '#000000');
  if (device === 'tablet') dot(body.id, 'Cámara', bodyWidth / 2, shape.top / 2, u * 0.35, EDGE);
  if (device === 'laptop') {
    dot(body.id, 'Cámara', bodyWidth / 2, shape.top / 2, u * 0.25, EDGE);
    oblicua.create('rectangle', { name: 'Base', x: 0, y: bodyHeight, width, height: base, cornerRadius: [u * 0.3, u * 0.3, base * 0.8, base * 0.8], fills: paint('#c9c4d1') }, inside);
    oblicua.create('rectangle', { name: 'Muesca', x: width / 2 - bodyWidth * 0.07, y: bodyHeight, width: bodyWidth * 0.14, height: base * 0.35, cornerRadius: [0, 0, base * 0.3, base * 0.3], fills: paint('#a8a2b3') }, inside);
  }
  if (device === 'browser') {
    ['#ff6b61', '#f7bd45', '#4fc65a'].forEach((color, i) => dot(body.id, 'Botón', u * (1.9 + i * 1.5), shape.top / 2, u * 0.45, color));
    oblicua.create('rectangle', { name: 'Dirección', x: bodyWidth * 0.25, y: shape.top * 0.2, width: bodyWidth * 0.5, height: shape.top * 0.6, cornerRadius: shape.top * 0.3, fills: paint(WHITE) }, { parent: body.id });
  }
  finish((frame || body).id, 'Maqueta creada: ' + NAMES[device].toLowerCase());
};
`,
  html: `
<p>Elige una pantalla y toca el dispositivo. Se usa una copia: tu diseño queda igual.</p>
<style>#devices { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } #devices button { padding: 16px 8px; }</style>
<div id="devices">
<button data-device="phone">Teléfono</button><button data-device="tablet">Tablet</button>
<button data-device="laptop">Notebook</button><button data-device="browser">Navegador</button>
</div>
`,
  script: `
  for (const button of document.querySelectorAll('button')) button.onclick = () => send({ device: button.dataset.device });
`,
});
