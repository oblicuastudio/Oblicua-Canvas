import { builtin } from './kit';

/** Limpiar la página: medidas con decimales y capas que no se ven. */
export const cleanUp = builtin({
  id: 'limpiar',
  name: 'Limpiar la página',
  description: 'Redondea medidas con decimales y quita capas vacías u ocultas.',
  size: [300, 268],
  code: `
/* Dentro de componentes e instancias no se toca nada: una capa oculta ahí suele ser una variante. */
const CLOSED = ['component', 'componentSet', 'instance'];
const RESIZABLE = ['rectangle', 'ellipse', 'polygon', 'star'];
const decimal = (v) => typeof v === 'number' && Math.abs(v - Math.round(v)) > 0.001;
const review = () => {
  const found = { round: [], empty: [], hidden: [] };
  const visit = (parent) => {
    for (const node of oblicua.getChildren(parent.id)) {
      if (node.locked) continue;
      if (node.visible === false) { found.hidden.push(node.id); continue; }
      if ((node.type === 'text' && !node.characters.trim()) || (node.type === 'group' && node.children.length === 0)) {
        found.empty.push(node.id);
        continue;
      }
      const flows = parent.layout && !(node.layoutChild && node.layoutChild.absolute);
      const straight = !node.transform || (node.transform[0] === 1 && node.transform[1] === 0 && node.transform[2] === 0 && node.transform[3] === 1);
      if (straight && !flows) {
        const props = {};
        if (decimal(node.x)) props.x = Math.round(node.x);
        if (decimal(node.y)) props.y = Math.round(node.y);
        if (RESIZABLE.includes(node.type)) {
          if (decimal(node.width)) props.width = Math.max(1, Math.round(node.width));
          if (decimal(node.height)) props.height = Math.max(1, Math.round(node.height));
        }
        if (Object.keys(props).length > 0) found.round.push({ id: node.id, props });
      }
      if (node.children.length > 0 && !CLOSED.includes(node.type)) visit(node);
    }
  };
  visit(oblicua.currentPage);
  return found;
};
const report = () => {
  const { round, empty, hidden } = review();
  oblicua.ui.postMessage({ round: round.length, empty: empty.length, hidden: hidden.length });
};
report();
oblicua.ui.onmessage = (message) => {
  const found = review();
  let count = 0;
  if (message.round) for (const { id, props } of found.round) { oblicua.update(id, props); count++; }
  const gone = [...(message.empty ? found.empty : []), ...(message.hidden ? found.hidden : [])];
  if (gone.length > 0) { oblicua.remove(gone); count += gone.length; }
  oblicua.notify(count === 0 ? 'No había nada que limpiar' : count === 1 ? '1 capa arreglada' : count + ' capas arregladas');
  report();
};
`,
  html: `
<p>En esta página. Los componentes, las instancias y las capas bloqueadas no se tocan.</p>
<label class="check"><input id="round" type="checkbox" checked><span>Redondear medidas <b id="n-round"></b></span></label>
<label class="check"><input id="empty" type="checkbox" checked><span>Quitar textos y grupos vacíos <b id="n-empty"></b></span></label>
<label class="check" style="margin-bottom:14px"><input id="hidden" type="checkbox"><span>Quitar capas ocultas <b id="n-hidden"></b></span></label>
<button class="primary" id="clean">Limpiar</button>
<p style="margin-top:12px">Todo se deshace de una vez con Ctrl+Z.</p>
`,
  script: `
  const kinds = ['round', 'empty', 'hidden'];
  let counts = {};
  const refresh = () => { $('clean').disabled = !kinds.some((kind) => $(kind).checked && counts[kind] > 0); };
  receive((message) => {
    counts = message;
    for (const kind of kinds) $('n-' + kind).textContent = '(' + message[kind] + ')';
    refresh();
  });
  for (const kind of kinds) $(kind).onchange = refresh;
  $('clean').onclick = () => send(Object.fromEntries(kinds.map((kind) => [kind, $(kind).checked])));
`,
});
