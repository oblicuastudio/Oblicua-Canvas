/**
 * Lo que comparten los plugins incluidos (ADR 0087): funciones que se agregan antes del código
 * de cada uno y el aspecto de sus ventanas. Son plugins comunes: corren en el mismo sandbox y
 * con la misma API que cualquiera.
 */
import { type PluginBundle, type PluginManifest, parseManifest } from '../manifest';

/** Funciones para el código (corren dentro de QuickJS). */
const CODE = `
const hexColor = (hex) => ({
  r: parseInt(hex.slice(1, 3), 16) / 255,
  g: parseInt(hex.slice(3, 5), 16) / 255,
  b: parseInt(hex.slice(5, 7), 16) / 255,
  a: 1,
});
const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const paint = (color) => [{ type: 'solid', color: typeof color === 'string' ? hexColor(color) : color }];
const channel = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
const contrast = (a, b) => {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const inkOn = (c) => (contrast(BLACK, c) >= contrast(WHITE, c) ? BLACK : WHITE);
const pageColor = () => {
  const page = oblicua.currentPage;
  return page.mode === 'whiteboard' ? { r: 0.96, g: 0.96, b: 0.97, a: 1 } : page.background || WHITE;
};
const clampInt = (value, min, max) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};
/* En el centro de lo que se ve; si ahí ya hay algo, a la derecha de todo. */
const placeFor = (width, height) => {
  const view = oblicua.getViewport();
  const x = Math.round(view.x + (view.width - width) / 2);
  const y = Math.round(view.y + (view.height - height) / 2);
  const others = oblicua.currentPage.children.map((id) => oblicua.getBounds(id)).filter(Boolean);
  const busy = others.some((b) => b.x < x + width && b.x + b.width > x && b.y < y + height && b.y + b.height > y);
  if (!busy) return { x, y };
  return { x: Math.round(Math.max(...others.map((b) => b.x + b.width)) + 80), y };
};
/* Las capas de texto elegidas (o las que hay adentro), de arriba hacia abajo. */
const selectedTexts = () => {
  const found = new Map();
  for (const node of oblicua.selection) {
    if (node.type === 'text') found.set(node.id, node);
    else for (const text of oblicua.findAll({ type: 'text' }, node.id)) found.set(text.id, text);
  }
  return [...found.values()]
    .map((node) => ({ node, box: oblicua.getBounds(node.id) || { x: 0, y: 0 } }))
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
    .map((item) => item.node);
};
const setText = (id, characters) => oblicua.update(id, { characters, styleRuns: [] });
const label = (parent, characters, box, style, color) =>
  oblicua.create('text', {
    name: characters.slice(0, 40) || 'Texto',
    characters,
    x: box.x, y: box.y, width: box.width, height: box.height,
    autoResize: 'none',
    style,
    fills: paint(color),
  }, { parent });
const finish = (id, message) => {
  oblicua.setSelection([id]);
  oblicua.zoomToSelection();
  oblicua.notify(message);
  oblicua.closePlugin();
};
`;

/** Aspecto de las ventanas: los colores del editor, que el iframe aislado no puede leer. */
const STYLE = `
<style>
  * { box-sizing: border-box; }
  html { scrollbar-color: #3a3146 transparent; scrollbar-width: thin; }
  body { font: 13px/1.4 Manrope, system-ui, sans-serif; margin: 0; padding: 14px; color: #f3eff7; background: #1e1926; }
  p { margin: 0 0 12px; color: #b9afc6; }
  p:empty { display: none; }
  fieldset { border: 0; margin: 0 0 14px; padding: 0; min-width: 0; }
  legend, .label { display: block; padding: 0; margin: 0 0 6px; color: #b9afc6; font-size: 12px; font-weight: 600; }
  .field { display: block; margin-bottom: 14px; }
  .line { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; }
  .line .label { margin: 0; }
  input[type=text], input[type=number], input[type=month], textarea {
    width: 100%; padding: 7px 9px; border: 1px solid #7d7090; border-radius: 8px;
    background: #15111b; color: inherit; font: inherit; color-scheme: dark;
  }
  .line input[type=number] { width: 88px; }
  textarea { resize: none; font-size: 12px; }
  input[type=color] { width: 44px; height: 30px; padding: 2px; border: 1px solid #7d7090; border-radius: 8px; background: #15111b; }
  input[type=range], input[type=checkbox] { color-scheme: dark; }
  input[type=checkbox] { width: 16px; height: 16px; margin: 0; accent-color: #8b2cf5; flex: none; }
  .check { display: flex; align-items: center; gap: 9px; padding: 6px 0; }
  .pills { display: flex; flex-wrap: wrap; gap: 6px; }
  .pills label { position: relative; }
  .pills input { position: absolute; inset: 0; opacity: 0; margin: 0; }
  .pills span { display: block; padding: 6px 11px; border: 1px solid #3a3146; border-radius: 999px; background: #2a2335; }
  .pills input:checked + span { border-color: #8b2cf5; background: #8b2cf5; color: #fff; }
  button { padding: 9px 12px; border: 0; border-radius: 9px; background: #2a2335; color: inherit; font: inherit; font-weight: 600; }
  button:hover { background: #3a3146; }
  button.primary { width: 100%; background: #8b2cf5; color: #fff; }
  button.primary:hover { background: #9b45f7; }
  button:disabled { opacity: 0.5; }
  :focus-visible, .pills input:focus-visible + span { outline: 2px solid #d08cff; outline-offset: 2px; }
  .preview { display: block; width: 100%; margin-bottom: 14px; border-radius: 10px; background: #15111b; }
</style>
`;

/** Atajos para el script de la ventana. */
const SCRIPT = `
  const $ = (id) => document.getElementById(id);
  const send = (message) => parent.postMessage({ pluginMessage: message }, '*');
  const picked = (name) => document.querySelector('input[name="' + name + '"]:checked').value;
  const receive = (handler) => {
    window.onmessage = (event) => { if (event.data && event.data.pluginMessage) handler(event.data.pluginMessage); };
  };
`;

/** Opciones a la vista (botones de radio), en lugar de un desplegable. */
export function pills(
  name: string,
  legend: string,
  options: readonly (readonly [value: string, label: string])[],
): string {
  const items = options.map(
    ([value, text], index) =>
      `<label><input type="radio" name="${name}" value="${value}"${index === 0 ? ' checked' : ''}><span>${text}</span></label>`,
  );
  return `<fieldset><legend>${legend}</legend><div class="pills">${items.join('')}</div></fieldset>`;
}

interface BuiltinPlugin {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Tamaño de la ventana. */
  readonly size: readonly [width: number, height: number];
  readonly code: string;
  readonly html: string;
  readonly script: string;
}

export function builtin(plugin: BuiltinPlugin): PluginBundle {
  const manifest: PluginManifest = parseManifest({
    id: `oblicua.${plugin.id}`,
    name: plugin.name,
    version: '1.0.0',
    description: plugin.description,
    author: 'Oblicua Core',
    main: 'code.js',
    ui: 'ui.html',
  });
  const [width, height] = plugin.size;
  return {
    manifest,
    code: `${CODE}\noblicua.ui.resize(${width}, ${height});\n${plugin.code}`,
    ui: `${STYLE}${plugin.html}<script>${SCRIPT}${plugin.script}</script>`,
  };
}
