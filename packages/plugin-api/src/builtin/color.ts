import { builtin, pills } from './kit';

/** Paleta: a partir de un color, una serie que combina. */
export const palette = builtin({
  id: 'paleta',
  name: 'Paleta de colores',
  description: 'A partir de un color arma tonos y combinaciones, con su código.',
  size: [300, 302],
  code: `
oblicua.ui.onmessage = (message) => {
  const colors = Array.isArray(message.colors) ? message.colors.filter(isHex).slice(0, 12) : [];
  if (colors.length === 0) return;
  const size = 120;
  const at = placeFor(colors.length * size, 140);
  const frame = oblicua.create('frame', {
    name: 'Paleta', x: at.x, y: at.y, width: colors.length * size, height: 140, cornerRadius: 16, fills: [],
  });
  colors.forEach((hex, i) => {
    const swatch = oblicua.create('frame', {
      name: hex.toUpperCase(), x: i * size, y: 0, width: size, height: 140, fills: paint(hex),
    }, { parent: frame.id });
    label(swatch.id, hex.toUpperCase(), { x: 12, y: 110, width: size - 24, height: 18 },
      { fontSize: 13, fontWeight: 600 }, inkOn(hexColor(hex)));
  });
  finish(frame.id, 'Paleta de ' + colors.length + ' colores creada');
};
`,
  html: `
<label class="line"><span class="label">Color de base</span><input id="base" type="color" value="#8b2cf5"></label>
${pills('mode', 'Combinación', [
  ['tones', 'Tonos'],
  ['analogous', 'Vecinos'],
  ['complement', 'Opuesto'],
  ['triad', 'Tríada'],
])}
<div id="preview" role="img" aria-label="Vista previa de la paleta" style="display:flex;height:64px;margin-bottom:14px;border-radius:10px;overflow:hidden"></div>
<button class="primary" id="create">Crear la paleta</button>
`,
  script: `
  const toHsl = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    if (d === 0) return [0, 0, l];
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
  };
  const toHex = (h, s, l) => {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + ((h % 360) + 360) % 360 / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  };
  const colors = () => {
    const base = $('base').value;
    const [h, s, l] = toHsl(base);
    const mode = picked('mode');
    if (mode === 'tones') return [0.96, 0.9, 0.8, 0.68, 0.56, 0.46, 0.37, 0.28, 0.2, 0.12].map((v) => toHex(h, s, v));
    const light = Math.min(0.92, l + 0.25), dark = Math.max(0.12, l - 0.2);
    if (mode === 'analogous') return [toHex(h - 40, s, l), toHex(h - 20, s, l), base, toHex(h + 20, s, l), toHex(h + 40, s, l)];
    if (mode === 'complement') return [toHex(h, s, dark), base, toHex(h, s, light), toHex(h + 180, s, light), toHex(h + 180, s, l), toHex(h + 180, s, dark)];
    return [base, toHex(h, s, light), toHex(h + 120, s, l), toHex(h + 120, s, light), toHex(h + 240, s, l), toHex(h + 240, s, light)];
  };
  const draw = () => $('preview').replaceChildren(...colors().map((color) => {
    const box = document.createElement('div');
    box.style.cssText = 'flex:1;background:' + color;
    return box;
  }));
  for (const input of document.querySelectorAll('input')) input.oninput = draw;
  draw();
  $('create').onclick = () => send({ colors: colors() });
`,
});

/** Contraste: encuentra los textos que no se leen bien (WCAG AA) y los corrige. */
export const contrastCheck = builtin({
  id: 'contraste',
  name: 'Contraste',
  description: 'Encuentra los textos que cuesta leer sobre su fondo y los corrige.',
  size: [320, 340],
  code: `
const MAX_LISTED = 100;
const over = (top, alpha, bottom) => ({
  r: top.r * alpha + bottom.r * (1 - alpha),
  g: top.g * alpha + bottom.g * (1 - alpha),
  b: top.b * alpha + bottom.b * (1 - alpha),
  a: 1,
});
const shown = (paints) => (paints || []).filter((p) => p.visible !== false && (p.opacity ?? 1) > 0);
const covers = (a, b) => a && a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.width >= b.x + b.width - 1 && a.y + a.height >= b.y + b.height - 1;

/* Recorre la página en el orden en que se dibuja y guarda qué hay detrás de cada texto. */
const review = () => {
  const failing = [];
  let checked = 0, unknown = 0;
  // Una sola lista: lo que se dibuja antes queda detrás de todo lo que viene después.
  const behind = [];
  const visit = (parent, alpha) => {
    for (const node of oblicua.getChildren(parent)) {
      const opacity = alpha * (node.opacity ?? 1);
      if (node.visible === false || opacity === 0) continue;
      const box = oblicua.getBounds(node.id);
      if (!box) continue;
      const paints = shown(node.fills);
      if (node.type === 'text') {
        const top = paints[paints.length - 1];
        if (!node.characters.trim() || !top) continue;
        const back = behind.filter((layer) => covers(layer.box, box));
        if (top.type !== 'solid' || back.some((layer) => !layer.color)) { unknown++; continue; }
        let color = pageColor();
        for (const layer of back) color = over(layer.color, layer.alpha, color);
        checked++;
        const ink = over(top.color, (top.color.a ?? 1) * (top.opacity ?? 1) * opacity, color);
        const style = node.style || {};
        const large = style.fontSize >= 24 || (style.fontSize >= 18.66 && style.fontWeight >= 700);
        const goal = large ? 3 : 4.5;
        const ratio = contrast(ink, color);
        if (ratio < goal) failing.push({ id: node.id, text: node.characters.slice(0, 60), ratio, goal, ink, back: color, translucent: opacity < 1 });
        continue;
      }
      for (const fill of paints) {
        if (node.type === 'group') break;
        if (fill.type === 'solid') behind.push({ box, color: fill.color, alpha: (fill.color.a ?? 1) * (fill.opacity ?? 1) * opacity });
        else behind.push({ box });
      }
      if (node.children.length > 0) visit(node.id, opacity);
    }
  };
  visit(oblicua.currentPage.id, 1);
  return { failing, checked, unknown };
};
const report = () => {
  const { failing, checked, unknown } = review();
  oblicua.ui.postMessage({
    type: 'report', checked, unknown, total: failing.length,
    items: failing.slice(0, MAX_LISTED).map(({ id, text, ratio, goal, ink, back }) => ({ id, text, ratio, goal, ink, back })),
  });
};
/* El color más parecido al original que llega a la meta. */
const readable = (ink, back, goal) => {
  const target = inkOn(back);
  for (let step = 1; step <= 40; step++) {
    const color = over(target, step / 40, ink);
    const rounded = { r: Math.round(color.r * 255) / 255, g: Math.round(color.g * 255) / 255, b: Math.round(color.b * 255) / 255, a: 1 };
    if (contrast(rounded, back) >= goal) return rounded;
  }
  return target;
};
report();
oblicua.ui.onmessage = (message) => {
  if (message.type === 'scan') return report();
  if (message.type === 'show') {
    if (!oblicua.getNode(message.id)) return report();
    oblicua.setSelection([message.id]);
    oblicua.zoomToSelection();
    return;
  }
  if (message.type === 'fix') {
    const wanted = review().failing.filter((item) => message.id === undefined || item.id === message.id);
    for (const item of wanted) {
      oblicua.update(item.id, {
        fills: paint(readable(item.ink, item.back, item.goal)),
        ...(item.translucent ? { opacity: 1 } : {}),
      });
    }
    if (wanted.length > 0) oblicua.notify(wanted.length === 1 ? '1 texto corregido' : wanted.length + ' textos corregidos');
    report();
  }
};
`,
  html: `
<style>
  ul { list-style: none; margin: 0 0 12px; padding: 0; height: 226px; overflow: auto; }
  li { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
  li button.show { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; padding: 7px 9px; font-weight: 400; text-align: left; }
  .sample { flex: none; width: 30px; height: 26px; border-radius: 6px; font-weight: 700; text-align: center; line-height: 26px; }
  .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ratio { color: #ff6b86; font-variant-numeric: tabular-nums; }
  .row { display: flex; gap: 8px; }
  .row button { flex: 1; }
</style>
<p id="summary" role="status">Revisando…</p>
<ul id="list" aria-label="Textos con poco contraste"></ul>
<div class="row"><button id="scan">Revisar otra vez</button><button class="primary" id="fix" disabled>Corregir todos</button></div>
`,
  script: `
  const css = (c) => 'rgb(' + [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join(' ') + ')';
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  receive((report) => {
    const { checked, unknown, total, items } = report;
    $('summary').textContent = (checked === 0 && unknown === 0 ? 'Esta página no tiene textos.'
      : total === 0 ? (checked === 0 ? '' : 'Todo se lee bien: ' + checked + (checked === 1 ? ' texto revisado.' : ' textos revisados.'))
      : total + ' de ' + checked + (total === 1 ? ' no llega' : ' no llegan') + ' al contraste mínimo (AA).')
      + (unknown > 0 ? ' ' + unknown + ' sobre una imagen o un degradado: míralos a ojo.' : '');
    $('fix').disabled = total === 0;
    $('list').replaceChildren(...items.map((item) => {
      const row = element('li');
      const show = element('button', 'show');
      show.title = 'Ver en el lienzo';
      const sample = element('span', 'sample', 'Aa');
      sample.setAttribute('aria-hidden', 'true');
      sample.style.color = css(item.ink);
      sample.style.background = css(item.back);
      show.append(sample, element('span', 'name', item.text), element('span', 'ratio', (Math.floor(item.ratio * 10) / 10).toString().replace('.', ',')));
      show.onclick = () => send({ type: 'show', id: item.id });
      const fix = element('button', '', 'Corregir');
      fix.setAttribute('aria-label', 'Corregir ' + item.text);
      fix.onclick = () => send({ type: 'fix', id: item.id });
      row.append(show, fix);
      return row;
    }));
  });
  $('scan').onclick = () => send({ type: 'scan' });
  $('fix').onclick = () => send({ type: 'fix' });
`,
});
