/**
 * Plugins de ejemplo que vienen con el editor. Sirven de muestra de la API y de prueba de
 * punta a punta del sandbox y de la interfaz.
 */
import { type PluginBundle, parseManifest } from './manifest';

/** Grilla de rectángulos: con interfaz (filas, columnas, tamaño y separación). */
export const gridExample: PluginBundle = {
  manifest: parseManifest({
    id: 'oblicua.ejemplo-grilla',
    name: 'Grilla de rectángulos',
    version: '1.0.0',
    description: 'Crea una grilla de rectángulos dentro de un marco.',
    author: 'Oblicua Core',
    main: 'code.js',
    ui: 'ui.html',
  }),
  code: `
oblicua.ui.resize(260, 280);
oblicua.ui.onmessage = (message) => {
  if (message.type === 'cancel') return oblicua.closePlugin();
  if (message.type !== 'create') return;
  const rows = Math.max(1, Math.min(50, Math.round(message.rows)));
  const cols = Math.max(1, Math.min(50, Math.round(message.cols)));
  const size = Math.max(1, message.size);
  const gap = Math.max(0, message.gap);
  const width = cols * size + (cols - 1) * gap;
  const height = rows * size + (rows - 1) * gap;
  const view = oblicua.getViewport();
  const x = Math.round(view.x + (view.width - width) / 2);
  const y = Math.round(view.y + (view.height - height) / 2);
  const frame = oblicua.create('frame', { name: 'Grilla', x, y, width, height });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      oblicua.create('rectangle', {
        name: 'Celda ' + (r + 1) + '-' + (c + 1),
        x: c * (size + gap),
        y: r * (size + gap),
        width: size,
        height: size,
        fills: [{ type: 'solid', color: { r: 0.42, g: 0.36, b: 0.95, a: 1 } }],
      }, { parent: frame.id });
    }
  }
  oblicua.setSelection([frame.id]);
  oblicua.notify('Grilla de ' + rows + ' × ' + cols + ' creada');
  oblicua.closePlugin();
};
`,
  ui: `
<style>
  body { font: 13px system-ui, sans-serif; margin: 0; padding: 14px; color: #e8e8ea; background: #1c1c1f; }
  label { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
  input { width: 80px; background: #2a2a2e; color: inherit; border: 1px solid #3a3a40; border-radius: 6px; padding: 4px 6px; }
  .row { display: flex; gap: 8px; margin-top: 14px; }
  button { flex: 1; padding: 7px; border-radius: 6px; border: 0; cursor: pointer; }
  #create { background: #6b5cf2; color: white; }
  #cancel { background: #2a2a2e; color: inherit; }
</style>
<label>Filas <input id="rows" type="number" value="3" min="1" max="50"></label>
<label>Columnas <input id="cols" type="number" value="4" min="1" max="50"></label>
<label>Tamaño <input id="size" type="number" value="40" min="1"></label>
<label>Separación <input id="gap" type="number" value="8" min="0"></label>
<div class="row"><button id="cancel">Cancelar</button><button id="create">Crear</button></div>
<script>
  const value = (id) => Number(document.getElementById(id).value);
  document.getElementById('create').onclick = () => parent.postMessage({ pluginMessage: {
    type: 'create', rows: value('rows'), cols: value('cols'), size: value('size'), gap: value('gap'),
  } }, '*');
  document.getElementById('cancel').onclick = () => parent.postMessage({ pluginMessage: { type: 'cancel' } }, '*');
</script>
`,
};

/** Renombrar en secuencia: sin interfaz; renombra la selección como "Nombre 1", "Nombre 2"… */
export const renameExample: PluginBundle = {
  manifest: parseManifest({
    id: 'oblicua.ejemplo-renombrar',
    name: 'Renombrar en secuencia',
    version: '1.0.0',
    description:
      'Numera las capas seleccionadas en el orden en que se ven (de arriba hacia abajo).',
    author: 'Oblicua Core',
    main: 'code.js',
  }),
  code: `
const selection = oblicua.selection;
if (selection.length === 0) {
  oblicua.notify('Primero selecciona las capas a renombrar', { error: true });
} else {
  const sorted = [...selection].sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const base = sorted[0].name.replace(/\\s*\\d+$/, '') || 'Capa';
  sorted.forEach((node, i) => oblicua.update(node.id, { name: base + ' ' + (i + 1) }));
  oblicua.notify(sorted.length === 1 ? '1 capa renombrada' : sorted.length + ' capas renombradas');
}
oblicua.closePlugin();
`,
};
