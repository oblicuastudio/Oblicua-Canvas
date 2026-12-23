import { builtin, pills } from './kit';

/** Elegir parecidas: todas las capas de la página que comparten algo con la elegida. */
export const selectSimilar = builtin({
  id: 'elegir-parecidas',
  name: 'Elegir parecidas',
  description: 'Elige todas las capas con el mismo color, texto, tamaño, tipo o nombre.',
  size: [280, 164],
  code: `
const visiblePaints = (paints) => JSON.stringify((paints || []).filter((p) => p.visible !== false));
const KEYS = {
  fill: (n) => (n.fills && n.fills.length ? visiblePaints(n.fills) : null),
  stroke: (n) => (n.strokes && n.strokes.length ? visiblePaints(n.strokes) : null),
  text: (n) => (n.style ? [n.style.fontFamily, n.style.fontSize, n.style.fontWeight, n.style.fontStyle].join('|') : null),
  size: (n) => (n.width === undefined ? null : Math.round(n.width) + 'x' + Math.round(n.height)),
  type: (n) => n.type,
  name: (n) => n.name.trim().toLowerCase(),
};
const MISSING = { fill: 'no tiene relleno', stroke: 'no tiene trazo', text: 'no es un texto', size: 'no tiene tamaño' };
oblicua.ui.onmessage = (message) => {
  const key = KEYS[message.kind];
  const [model] = oblicua.selection;
  if (!key) return;
  if (!model) return oblicua.notify('Primero elige una capa de muestra', { error: true });
  const wanted = key(model);
  if (wanted === null) return oblicua.notify('La capa elegida ' + MISSING[message.kind], { error: true });
  const found = oblicua.findAll().filter((node) => node.visible !== false && !node.locked && key(node) === wanted);
  oblicua.setSelection(found.map((node) => node.id));
  oblicua.notify(found.length === 1 ? 'No hay otra igual' : found.length + ' capas elegidas');
};
`,
  html: `
<p>Elige una capa de muestra y toca qué tienen que compartir las demás.</p>
<div id="kinds" class="pills"></div>
`,
  script: `
  for (const [kind, text] of [['fill','Relleno'],['stroke','Trazo'],['text','Letra'],['size','Tamaño'],['type','Tipo'],['name','Nombre']]) {
    const button = document.createElement('button');
    button.textContent = text;
    button.onclick = () => send({ kind });
    $('kinds').append(button);
  }
`,
});

/** Renombrar capas: buscar y reemplazar, con una plantilla y vista previa. */
export const renameLayers = builtin({
  id: 'renombrar-capas',
  name: 'Renombrar capas',
  description: 'Cambia muchos nombres juntos: buscar y reemplazar, números y medidas.',
  size: [320, 370],
  code: String.raw`
const targets = () => oblicua.selection
  .map((node) => ({ node, box: oblicua.getBounds(node.id) || { x: 0, y: 0 } }))
  .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
  .map((item) => item.node);
const renamed = (nodes, { find, replace, template, from }) => {
  const start = clampInt(from, 0, 99999);
  const digits = Math.max(2, String(start + nodes.length - 1).length);
  return nodes.map((node, i) => {
    const values = {
      nombre: find ? node.name.split(find).join(replace || '') : node.name,
      n: String(start + i),
      nn: String(start + i).padStart(digits, '0'),
      ancho: String(Math.round(node.width || 0)),
      alto: String(Math.round(node.height || 0)),
    };
    const name = String(template || '{nombre}').replace(/\{(nombre|nn|n|ancho|alto)\}/g, (_, key) => values[key]).trim();
    return { id: node.id, before: node.name, after: name || node.name };
  });
};
let last = { template: '{nombre}', from: 1 };
const preview = () => {
  const nodes = targets();
  oblicua.ui.postMessage({ total: nodes.length, items: renamed(nodes, last).slice(0, 30).map(({ before, after }) => ({ before, after })) });
};
oblicua.on('selectionchange', preview);
preview();
oblicua.ui.onmessage = (message) => {
  last = message;
  if (message.type !== 'apply') return preview();
  const changes = renamed(targets(), message).filter((item) => item.after !== item.before);
  for (const item of changes) oblicua.update(item.id, { name: item.after.slice(0, 200) });
  oblicua.notify(changes.length === 0 ? 'No había nombres para cambiar' : changes.length === 1 ? '1 capa renombrada' : changes.length + ' capas renombradas');
  preview();
};
`,
  html: `
<style>
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .two .field, .names { margin-bottom: 10px; }
  .tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 12px; }
  .tags button { padding: 4px 8px; font-size: 12px; font-weight: 500; }
  ul { list-style: none; margin: 0 0 12px; padding: 8px 10px; height: 104px; overflow: auto; border-radius: 8px; background: #15111b; font-size: 12px; }
  li { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li span { color: #968ba3; }
</style>
<div class="two">
<label class="field"><span class="label">Buscar</span><input id="find" type="text"></label>
<label class="field"><span class="label">Cambiar por</span><input id="replace" type="text"></label>
<label class="field"><span class="label">Nombre nuevo</span><input id="template" type="text" value="{nombre}"></label>
<label class="field"><span class="label">Empezar en</span><input id="from" type="number" min="0" value="1"></label>
</div>
<div class="tags" id="tags" role="group" aria-label="Agregar al nombre"></div>
<ul id="list" aria-label="Vista previa" tabindex="0"></ul>
<button class="primary" id="apply" disabled>Renombrar</button>
`,
  script: `
  const values = (type) => ({ type, find: $('find').value, replace: $('replace').value, template: $('template').value, from: $('from').value });
  const preview = () => send(values('preview'));
  for (const input of document.querySelectorAll('input')) input.oninput = preview;
  for (const [tag, text] of [['{nombre}','Nombre'],['{n}','1, 2, 3'],['{nn}','01, 02'],['{ancho}','Ancho'],['{alto}','Alto']]) {
    const button = document.createElement('button');
    button.textContent = text;
    button.onclick = () => {
      const field = $('template');
      field.value = (field.value.trimEnd() + ' ' + tag).trimStart();
      field.focus();
      preview();
    };
    $('tags').append(button);
  }
  receive(({ total, items }) => {
    $('apply').disabled = total === 0;
    $('apply').textContent = total === 0 ? 'Elige capas' : total === 1 ? 'Renombrar 1 capa' : 'Renombrar ' + total + ' capas';
    $('list').replaceChildren(...items.map(({ before, after }) => {
      const row = document.createElement('li');
      const old = document.createElement('span');
      old.textContent = before + ' → ';
      row.append(old, after);
      return row;
    }));
  });
  $('apply').onclick = () => send(values('apply'));
`,
});

/** Repetir: copias en línea o en círculo. */
export const repeat = builtin({
  id: 'repetir',
  name: 'Repetir',
  description: 'Copia lo elegido en línea o en círculo, girando y desvaneciéndose.',
  size: [300, 358],
  code: `
const times = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const turn = (degrees, cx, cy) => {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};
const number = (value, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0;
};
oblicua.ui.onmessage = (message) => {
  const models = oblicua.selection;
  if (models.length === 0) return oblicua.notify('Primero elige lo que quieres repetir', { error: true });
  if (models.length > 1) return oblicua.notify('Agrupa las capas para repetirlas juntas', { error: true });
  const [model] = models;
  if (!model.transform || !model.size && model.type !== 'group') return oblicua.notify('Esa capa no se puede repetir', { error: true });
  const count = clampInt(message.count, 2, 100);
  // El centro, en las coordenadas del contenedor (los grupos no tienen tamaño propio).
  const box = oblicua.getBounds(model.id), home = oblicua.getBounds(model.parent);
  if (!box) return;
  const m = model.transform;
  let cx, cy;
  if (model.size) {
    cx = m[0] * model.width / 2 + m[2] * model.height / 2 + m[4];
    cy = m[1] * model.width / 2 + m[3] * model.height / 2 + m[5];
  } else {
    const parent = oblicua.getNode(model.parent);
    const origin = parent.type === 'page' || !home ? { x: 0, y: 0 } : home;
    cx = box.x + box.width / 2 - origin.x;
    cy = box.y + box.height / 2 - origin.y;
  }
  const circle = message.mode === 'circle';
  const radius = number(message.radius, 1, 5000);
  const dx = number(message.dx, -5000, 5000), dy = number(message.dy, -5000, 5000);
  const spin = number(message.spin, -360, 360), fade = number(message.fade, 0, 100) / 100;
  const ids = [model.id];
  for (let i = 1; i < count; i++) {
    const [copy] = oblicua.duplicate(ids[ids.length - 1]);
    const step = circle
      ? turn((360 / count) * i, cx, cy + radius)
      : times([1, 0, 0, 1, dx * i, dy * i], turn(spin * i, cx, cy));
    oblicua.update(copy.id, { transform: times(step, m), opacity: (model.opacity ?? 1) * (1 - fade * (i / (count - 1))) });
    ids.push(copy.id);
  }
  const group = oblicua.group(ids, 'Repetición');
  finish(group.id, count + ' copias en ' + (circle ? 'círculo' : 'línea'));
};
`,
  html: `
<style>.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; } [hidden] { display: none !important; }</style>
${pills('mode', 'Cómo', [
  ['line', 'En línea'],
  ['circle', 'En círculo'],
])}
<label class="line"><span class="label">Cantidad, con el original</span><input id="count" type="number" min="2" max="100" value="6"></label>
<div class="two" id="line">
<label class="field"><span class="label">Paso horizontal</span><input id="dx" type="number" value="120"></label>
<label class="field"><span class="label">Paso vertical</span><input id="dy" type="number" value="0"></label>
</div>
<label class="line" id="circle" hidden><span class="label">Radio</span><input id="radius" type="number" min="1" value="200"></label>
<label class="line" id="spinning"><span class="label">Giro de cada copia (°)</span><input id="spin" type="number" min="-360" max="360" value="0"></label>
<label class="line"><span class="label">Desvanecer (%)</span><input id="fade" type="number" min="0" max="100" value="0"></label>
<button class="primary" id="create">Repetir</button>
`,
  script: `
  for (const radio of document.querySelectorAll('input[name=mode]')) radio.onchange = () => {
    const circle = picked('mode') === 'circle';
    $('line').hidden = circle;
    $('spinning').hidden = circle;
    $('circle').hidden = !circle;
  };
  $('create').onclick = () => send({ mode: picked('mode'), count: $('count').value, dx: $('dx').value, dy: $('dy').value, radius: $('radius').value, spin: $('spin').value, fade: $('fade').value });
`,
});

/** Flechas de flujo entre pantallas. */
export const flowArrows = builtin({
  id: 'flechas',
  name: 'Flechas de flujo',
  description: 'Une pantallas o capas con flechas, en el orden en que las eliges.',
  size: [280, 264],
  code: `
oblicua.ui.onmessage = (message) => {
  const boxes = oblicua.selection.map((node) => ({ name: node.name, box: oblicua.getBounds(node.id) })).filter((item) => item.box);
  if (boxes.length < 2) return oblicua.notify('Elige dos capas o más, en el orden del recorrido', { error: true });
  const color = isHex(message.color) ? message.color : '#8b2cf5';
  const weight = clampInt(message.weight, 1, 24);
  const ids = [];
  for (let i = 1; i < boxes.length; i++) {
    const a = boxes[i - 1].box, b = boxes[i].box;
    const gapX = Math.max(b.x - a.x - a.width, a.x - b.x - b.width);
    const gapY = Math.max(b.y - a.y - a.height, a.y - b.y - b.height);
    const across = gapX >= gapY;
    const forward = across ? b.x + b.width / 2 >= a.x + a.width / 2 : b.y + b.height / 2 >= a.y + a.height / 2;
    const d = forward ? 1 : -1;
    const start = across ? { x: forward ? a.x + a.width : a.x, y: a.y + a.height / 2 } : { x: a.x + a.width / 2, y: forward ? a.y + a.height : a.y };
    const end = across ? { x: forward ? b.x : b.x + b.width, y: b.y + b.height / 2 } : { x: b.x + b.width / 2, y: forward ? b.y : b.y + b.height };
    const points = [start], segments = [];
    const straight = across ? Math.abs(start.y - end.y) < 1 : Math.abs(start.x - end.x) < 1;
    if (message.shape === 'elbow' && !straight) {
      if (across) { const mid = (start.x + end.x) / 2; points.push({ x: mid, y: start.y }, { x: mid, y: end.y }); }
      else { const mid = (start.y + end.y) / 2; points.push({ x: start.x, y: mid }, { x: end.x, y: mid }); }
    }
    points.push(end);
    for (let p = 1; p < points.length; p++) segments.push({ start: p - 1, end: p });
    let angle = message.shape === 'line' ? Math.atan2(end.y - start.y, end.x - start.x) : across ? (forward ? 0 : Math.PI) : (d * Math.PI) / 2;
    if (message.shape === 'curve') {
      const pull = (across ? Math.abs(end.x - start.x) : Math.abs(end.y - start.y)) / 2;
      segments[0].tangentStart = across ? { x: d * pull, y: 0 } : { x: 0, y: d * pull };
      segments[0].tangentEnd = across ? { x: -d * pull, y: 0 } : { x: 0, y: -d * pull };
    }
    const tip = points.length - 1, head = 6 + weight * 3;
    for (const side of [0.5, -0.5]) {
      points.push({ x: end.x - Math.cos(angle + side) * head, y: end.y - Math.sin(angle + side) * head });
      segments.push({ start: tip, end: points.length - 1 });
    }
    const left = Math.min(...points.map((p) => p.x)), top = Math.min(...points.map((p) => p.y));
    const arrow = oblicua.create('vector', {
      name: 'Flecha a ' + boxes[i].name, x: left, y: top,
      width: Math.max(1, Math.max(...points.map((p) => p.x)) - left), height: Math.max(1, Math.max(...points.map((p) => p.y)) - top),
      network: { vertices: points.map((p) => ({ x: p.x - left, y: p.y - top })), segments, regions: [] },
      fills: [], strokes: paint(color), strokeWeight: weight, strokeCap: 'round', strokeJoin: 'round',
    });
    ids.push(arrow.id);
  }
  oblicua.setSelection(ids);
  oblicua.notify(ids.length === 1 ? '1 flecha creada' : ids.length + ' flechas creadas');
};
`,
  html: `
<p>Elige las capas en el orden del recorrido.</p>
${pills('shape', 'Forma', [
  ['curve', 'Curva'],
  ['elbow', 'En ángulo'],
  ['line', 'Recta'],
])}
<label class="line"><span class="label">Grosor</span><input id="weight" type="number" min="1" max="24" value="3"></label>
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#8b2cf5"></label>
<button class="primary" id="create">Unir con flechas</button>
`,
  script: `
  $('create').onclick = () => send({ shape: picked('shape'), weight: $('weight').value, color: $('color').value });
`,
});

/** Revisar el diseño: qué colores y letras se usan y qué quedó fuera de los estilos. */
export const designReview = builtin({
  id: 'revisar-diseno',
  name: 'Revisar el diseño',
  description: 'Muestra los colores y las letras que usas, y qué capas no siguen un estilo.',
  size: [320, 420],
  code: `
let groups = new Map();
const hexOf = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const review = () => {
  groups = new Map();
  const add = (kind, key, id) => {
    const full = kind + ':' + key;
    if (!groups.has(full)) groups.set(full, new Set());
    groups.get(full).add(id);
  };
  for (const node of oblicua.findAll()) {
    if (node.visible === false) continue;
    const styles = node.styleIds || {}, bound = node.boundVariables || {};
    for (const [paints, style, slot] of [[node.fills, 'fill', 'fills/'], [node.strokes, 'stroke', 'strokes/']]) {
      (paints || []).forEach((p, i) => {
        if (p.type !== 'solid' || p.visible === false) return;
        add('color', hexOf(p.color), node.id);
        if (!styles[style] && !bound[slot + i]) add('issue', 'color', node.id);
      });
    }
    if (node.type === 'text') {
      const style = node.style || {};
      add('font', style.fontFamily + ' · ' + style.fontSize, node.id);
      if (!styles.text) add('issue', 'text', node.id);
      if (style.fontSize < 12) add('issue', 'small', node.id);
    }
  }
  const list = (kind) => [...groups].filter(([key]) => key.startsWith(kind + ':'))
    .map(([key, ids]) => ({ key, name: key.slice(kind.length + 1), count: ids.size })).sort((a, b) => b.count - a.count).slice(0, 60);
  oblicua.ui.postMessage({ colors: list('color'), fonts: list('font'), issues: list('issue') });
};
review();
oblicua.ui.onmessage = (message) => {
  if (message.type === 'scan') return review();
  const ids = [...(groups.get(message.key) || [])].filter((id) => oblicua.getNode(id));
  if (ids.length === 0) return review();
  oblicua.setSelection(ids);
  oblicua.zoomToSelection();
};
`,
  html: `
<style>
  main { height: 344px; overflow: auto; margin: 0 -6px 10px 0; padding-right: 6px; }
  h2 { margin: 0 0 6px; color: #b9afc6; font-size: 12px; font-weight: 600; }
  section { margin-bottom: 14px; }
  .item { display: flex; align-items: center; gap: 9px; width: 100%; margin-bottom: 4px; padding: 7px 9px; font-weight: 400; text-align: left; }
  .item span:nth-last-child(2) { flex: 1; }
  .item b { color: #b9afc6; font-weight: 600; }
  .dot { width: 18px; height: 18px; border: 1px solid #7d7090; border-radius: 5px; }
</style>
<main id="report" tabindex="0" aria-label="Resultado"></main>
<button id="scan" style="width:100%">Revisar otra vez</button>
`,
  script: `
  const element = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
  const NAMES = { color: 'Con un color sin estilo ni variable', text: 'Textos sin estilo de texto', small: 'Textos de menos de 12 px' };
  const block = (title, items, dot, empty) => element('section', {}, element('h2', { textContent: title }),
    ...(items.length === 0 ? [element('p', { textContent: empty })] : items.map((item) => {
      const button = element('button', { className: 'item', title: 'Elegir estas capas' });
      if (dot) { const swatch = element('span', { className: 'dot' }); swatch.style.background = item.name; button.append(swatch); }
      button.append(element('span', { textContent: NAMES[item.name] || item.name }), element('b', { textContent: item.count }));
      button.onclick = () => send({ key: item.key });
      return button;
    })));
  receive(({ colors, fonts, issues }) => $('report').replaceChildren(
    block('Para mirar', issues, false, 'Todo sigue un estilo.'),
    block('Colores (' + colors.length + ')', colors, true, 'No hay colores.'),
    block('Letras (' + fonts.length + ')', fonts, false, 'No hay textos.')));
  $('scan').onclick = () => send({ type: 'scan' });
`,
});
