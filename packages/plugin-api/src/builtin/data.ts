import { builtin, pills } from './kit';

/** Tabla: pegada desde una planilla o escrita a mano, con auto-layout. */
export const table = builtin({
  id: 'tabla',
  name: 'Tabla',
  description: 'Pega celdas de Excel o Google Sheets y arma una tabla que se puede editar.',
  size: [340, 336],
  code: String.raw`
const MAX_ROWS = 60, MAX_COLUMNS = 12;
/* Celdas separadas por tabulación (planillas), punto y coma o coma, con comillas como en CSV. */
const parse = (source) => {
  const text = source.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const first = text.split('\n')[0];
  const mark = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === mark || c === '\n') {
      rows[rows.length - 1].push(cell.trim());
      cell = '';
      if (c === '\n') rows.push([]);
    } else cell += c;
  }
  rows[rows.length - 1].push(cell.trim());
  return rows.filter((row) => row.some((value) => value !== ''));
};
const numeric = (value) => /^[-+$€%\s]*\d[\d.,\s]*[%€$]?$/.test(value);
oblicua.ui.onmessage = (message) => {
  const rows = parse(String(message.text || ''));
  const columns = Math.max(0, ...rows.map((row) => row.length));
  if (rows.length === 0) return oblicua.notify('Pega o escribe los datos de la tabla', { error: true });
  if (rows.length > MAX_ROWS || columns > MAX_COLUMNS) {
    return oblicua.notify('Entran hasta ' + MAX_ROWS + ' filas y ' + MAX_COLUMNS + ' columnas', { error: true });
  }
  const header = message.header === true;
  const body = header ? rows.slice(1) : rows;
  // Cada columna, según su texto más largo; los números van a la derecha.
  const widths = [], right = [];
  for (let c = 0; c < columns; c++) {
    const longest = Math.max(...rows.map((row) => (row[c] || '').length));
    widths.push(Math.min(280, Math.max(88, Math.round(longest * 8.2) + 34)));
    const values = body.map((row) => row[c] || '').filter(Boolean);
    right.push(values.length > 0 && values.every(numeric));
  }
  const width = widths.reduce((sum, w) => sum + w, 0);
  const at = placeFor(width, rows.length * 44);
  const line = { r: 0.89, g: 0.88, b: 0.92, a: 1 };
  const frame = oblicua.create('frame', {
    name: 'Tabla', x: at.x, y: at.y, width, height: rows.length * 44, cornerRadius: 12,
    fills: paint(WHITE), strokes: paint(line), strokeWeight: 1, strokeAlign: 'inside',
    layout: { mode: 'vertical', sizing: { horizontal: 'fixed', vertical: 'hug' } },
  });
  rows.forEach((row, r) => {
    const top = header && r === 0;
    const striped = message.striped === true && (header ? r % 2 === 0 : r % 2 === 1);
    const band = oblicua.create('frame', {
      name: top ? 'Encabezado' : 'Fila ' + (header ? r : r + 1), width, height: 44,
      fills: top ? paint('#efeaf6') : striped ? paint('#faf8fc') : [],
      layout: { mode: 'horizontal', counterAlign: 'center', sizing: { horizontal: 'fixed', vertical: 'hug' } },
      layoutChild: { horizontal: 'fill', vertical: 'hug' },
    }, { parent: frame.id });
    for (let c = 0; c < columns; c++) {
      const cell = oblicua.create('frame', {
        name: 'Celda', width: widths[c], height: 44, fills: [],
        layout: { mode: 'horizontal', padding: { top: 12, right: 16, bottom: 12, left: 16 }, sizing: { horizontal: 'fixed', vertical: 'hug' } },
        layoutChild: { horizontal: c === columns - 1 ? 'fill' : 'fixed', vertical: 'hug' },
      }, { parent: band.id });
      oblicua.create('text', {
        name: row[c] || 'Vacío', characters: row[c] || ' ', width: widths[c] - 32, height: 20, autoResize: 'height',
        style: { fontSize: 14, fontWeight: top ? 700 : 400, lineHeight: { unit: 'px', value: 20 }, textAlign: right[c] ? 'right' : 'left' },
        fills: paint('#231c2e'), layoutChild: { horizontal: 'fill', vertical: 'hug' },
      }, { parent: cell.id });
    }
  });
  finish(frame.id, 'Tabla de ' + rows.length + ' × ' + columns + ' creada');
};
`,
  html: `
<label class="field"><span class="label">Celdas: pégalas de una planilla, o sepáralas con comas</span><textarea id="text" rows="8">Producto, Unidades, Total
Café molido, 120, $ 540.000
Yerba mate, 86, $ 301.000
Té verde, 42, $ 126.000</textarea></label>
<label class="check"><input id="header" type="checkbox" checked>La primera fila es el encabezado</label>
<label class="check" style="margin-bottom:12px"><input id="striped" type="checkbox">Filas alternadas</label>
<button class="primary" id="create">Crear la tabla</button>
`,
  script: `
  $('create').onclick = () => send({ text: $('text').value, header: $('header').checked, striped: $('striped').checked });
`,
});

/** Gráfico de barras, de líneas o de dona, con capas comunes. */
export const chart = builtin({
  id: 'grafico',
  name: 'Gráfico',
  description: 'Barras, líneas o dona a partir de tus datos, con capas que se editan.',
  size: [320, 360],
  code: String.raw`
const MAX_ITEMS = 24;
const toNumber = (raw) => {
  let value = raw.replace(/[^\d.,-]/g, '');
  if (!/\d/.test(value)) return NaN;
  if (value.includes(',') && value.includes('.')) {
    value = value.lastIndexOf(',') > value.lastIndexOf('.') ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  } else if (value.includes(',')) value = value.replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '');
  return Number(value);
};
const parse = (text) => text.split(/\r?\n/).filter((line) => line.trim()).map((line) => {
  const mark = ['\t', ';', ':'].find((m) => line.includes(m)) || ',';
  // Con comas, la primera separa el nombre: "Enero, 1,5" vale 1,5.
  const at = mark === ',' ? line.indexOf(',') : line.lastIndexOf(mark);
  return at < 0 ? { name: line.trim(), value: NaN } : { name: line.slice(0, at).trim(), value: toNumber(line.slice(at + 1)) };
});
const show = (n) => {
  const [whole, part] = String(Math.round(n * 100) / 100).split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, '.') + (part ? ',' + part : '');
};
/* Un tope redondo por encima del máximo: 1, 2, 2,5 o 5 por una potencia de diez. */
const ceiling = (max) => {
  if (max <= 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(max)));
  return [1, 2, 2.5, 5, 10].map((k) => k * power).find((v) => v >= max - 1e-9);
};
const INK = '#231c2e', SOFT = '#6f6679', GRID = '#e6e2ec';
/* Tonos del mismo color, del más fuerte al más claro. */
const shades = (hex, count) => {
  const c = hexColor(hex);
  return Array.from({ length: count }, (_, i) => {
    const k = count === 1 ? 0 : (i / (count - 1)) * 0.72;
    return { r: c.r + (1 - c.r) * k, g: c.g + (1 - c.g) * k, b: c.b + (1 - c.b) * k, a: 1 };
  });
};
const network = (points, closed) => {
  const segments = points.slice(closed ? 0 : 1).map((_, i) =>
    ({ start: i, end: (i + 1) % points.length, tangentStart: points[i].out || { x: 0, y: 0 }, tangentEnd: points[(i + 1) % points.length].in || { x: 0, y: 0 } }));
  return {
    vertices: points.map(({ x, y }) => ({ x, y })), segments,
    regions: closed ? [{ windingRule: 'nonzero', loops: [segments.map((_, i) => i)] }] : [],
  };
};
/* Sector de anillo entre dos ángulos, con curvas de hasta 90 grados. */
const ring = (cx, cy, outer, inner, from, to) => {
  const parts = Math.max(1, Math.ceil((to - from) / (Math.PI / 2) - 1e-9));
  const step = (to - from) / parts, k = (4 / 3) * Math.tan(step / 4);
  const arc = (radius, forward) => Array.from({ length: parts + 1 }, (_, i) => {
    const a = forward ? from + step * i : to - step * i, s = forward ? 1 : -1;
    const t = { x: -Math.sin(a) * radius * k * s, y: Math.cos(a) * radius * k * s };
    return {
      x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius,
      ...(i < parts ? { out: t } : {}), ...(i > 0 ? { in: { x: -t.x, y: -t.y } } : {}),
    };
  });
  return network(arc(outer, true).concat(arc(inner, false)), true);
};
oblicua.ui.onmessage = (message) => {
  const items = parse(String(message.text || ''));
  const bad = items.find((item) => !Number.isFinite(item.value) || item.value < 0);
  if (items.length === 0) return oblicua.notify('Escribe al menos un dato', { error: true });
  if (bad) return oblicua.notify('Falta un número (de cero para arriba) en «' + bad.name + '»', { error: true });
  if (items.length > MAX_ITEMS) return oblicua.notify('Entran hasta ' + MAX_ITEMS + ' datos', { error: true });
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (message.kind === 'donut' && total === 0) return oblicua.notify('Todos los valores son cero', { error: true });
  const color = isHex(message.color) ? message.color : '#8b2cf5';
  const width = message.kind === 'donut' ? 520 : Math.max(480, items.length * 64 + 96);
  const height = message.kind === 'donut' ? Math.max(280, items.length * 28 + 48) : 320;
  const at = placeFor(width, height);
  const names = { bars: 'Gráfico de barras', line: 'Gráfico de líneas', donut: 'Gráfico de dona' };
  if (!names[message.kind]) return;
  const frame = oblicua.create('frame', { name: names[message.kind], x: at.x, y: at.y, width, height, cornerRadius: 16, fills: paint(WHITE) });
  const inside = { parent: frame.id };
  const small = { fontSize: 12, textAlign: 'center', verticalAlign: 'center' };

  if (message.kind === 'donut') {
    const colors = shades(color, items.length), radius = 100, cx = 140, cy = height / 2;
    let angle = -Math.PI / 2;
    const top = (height - items.length * 28) / 2;
    items.forEach((item, i) => {
      const next = angle + (item.value / total) * Math.PI * 2;
      if (item.value > 0) {
        // Un círculo entero no puede empezar y terminar en el mismo punto: se deja un pelo.
        const end = item.value === total ? next - 0.0005 : next;
        oblicua.create('vector', {
          name: item.name, x: cx - radius, y: cy - radius, width: radius * 2, height: radius * 2,
          network: ring(radius, radius, radius, 60, angle, end), fills: paint(colors[i]),
          strokes: items.length > 1 ? paint(WHITE) : [], strokeWeight: 2, strokeJoin: 'round',
        }, inside);
      }
      angle = next;
      const y = top + i * 28;
      oblicua.create('rectangle', { name: 'Color', x: 280, y: y + 8, width: 12, height: 12, cornerRadius: 3, fills: paint(colors[i]) }, inside);
      label(frame.id, item.name, { x: 302, y, width: 130, height: 28 }, { fontSize: 13, verticalAlign: 'center' }, INK);
      label(frame.id, show((item.value / total) * 100).replace(/,\d+$/, '') + ' %', { x: 436, y, width: 60, height: 28 }, { fontSize: 13, fontWeight: 700, textAlign: 'right', verticalAlign: 'center' }, INK);
    });
    label(frame.id, show(total), { x: cx - 56, y: cy - 16, width: 112, height: 32 }, { fontSize: 22, fontWeight: 700, textAlign: 'center', verticalAlign: 'center' }, INK);
    return finish(frame.id, names.donut + ' creado');
  }

  const top = ceiling(Math.max(...items.map((item) => item.value)));
  const area = { x: 72, y: 32, width: width - 96, height: height - 80 };
  for (let i = 0; i <= 4; i++) {
    const y = area.y + (area.height * i) / 4;
    oblicua.create('line', { name: 'Guía', x: area.x, y, width: area.width, height: 0, strokes: paint(GRID), strokeWeight: 1 }, inside);
    label(frame.id, show(top * (1 - i / 4)), { x: 8, y: y - 10, width: 54, height: 20 }, { fontSize: 12, textAlign: 'right', verticalAlign: 'center' }, SOFT);
  }
  const slot = area.width / items.length;
  const points = items.map((item, i) => ({ x: area.x + slot * (i + 0.5), y: area.y + area.height * (1 - item.value / top) }));
  items.forEach((item, i) => {
    label(frame.id, item.name, { x: area.x + slot * i, y: area.y + area.height + 10, width: slot, height: 20 }, small, SOFT);
    if (message.kind === 'bars') {
      const w = Math.min(56, slot * 0.62), h = Math.max(1, area.y + area.height - points[i].y);
      oblicua.create('rectangle', { name: item.name, x: points[i].x - w / 2, y: area.y + area.height - h, width: w, height: h, cornerRadius: [Math.min(6, h), Math.min(6, h), 0, 0], fills: paint(color) }, inside);
    }
  });
  if (message.kind === 'line') {
    if (points.length > 1) {
      const left = points[0].x, high = Math.min(...points.map((p) => p.y));
      const low = Math.max(...points.map((p) => p.y));
      oblicua.create('vector', {
        name: 'Línea', x: left, y: high, width: Math.max(1, points[points.length - 1].x - left), height: Math.max(1, low - high),
        network: network(points.map((p) => ({ x: p.x - left, y: p.y - high })), false),
        fills: [], strokes: paint(color), strokeWeight: 3, strokeCap: 'round', strokeJoin: 'round',
      }, inside);
    }
    points.forEach((p, i) => oblicua.create('ellipse', { name: items[i].name, x: p.x - 5, y: p.y - 5, width: 10, height: 10, fills: paint(WHITE), strokes: paint(color), strokeWeight: 3 }, inside));
  }
  points.forEach((p, i) => label(frame.id, show(items[i].value), { x: p.x - slot / 2, y: p.y - (message.kind === 'line' ? 28 : 22), width: slot, height: 18 }, { ...small, fontWeight: 700 }, INK));
  finish(frame.id, names[message.kind] + ' creado');
};
`,
  html: `
${pills('kind', 'Tipo', [
  ['bars', 'Barras'],
  ['line', 'Líneas'],
  ['donut', 'Dona'],
])}
<label class="field"><span class="label">Datos: uno por línea, nombre y valor</span><textarea id="text" rows="7">Enero, 120
Febrero, 180
Marzo, 150
Abril, 240
Mayo, 310</textarea></label>
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#8b2cf5"></label>
<button class="primary" id="create">Crear el gráfico</button>
`,
  script: `
  $('create').onclick = () => send({ kind: picked('kind'), text: $('text').value, color: $('color').value });
`,
});

/** Calendario de un mes. */
export const calendar = builtin({
  id: 'calendario',
  name: 'Calendario',
  description: 'Dibuja el mes que elijas, con los días en su lugar.',
  size: [280, 260],
  code: String.raw`
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
oblicua.ui.onmessage = (message) => {
  const match = /^(\d{4})-(\d{2})$/.exec(String(message.month));
  const year = match ? Number(match[1]) : 0, month = match ? Number(match[2]) - 1 : -1;
  if (year < 1900 || month < 0 || month > 11) return oblicua.notify('Elige un mes', { error: true });
  const first = message.start === 'sunday' ? 0 : 1;
  const offset = (new Date(year, month, 1).getDay() - first + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((offset + days) / 7);
  const cell = 48, pad = 24, width = cell * 7 + pad * 2, height = 96 + weeks * cell + pad;
  const color = isHex(message.color) ? message.color : '#8b2cf5';
  const at = placeFor(width, height);
  const title = MONTHS[month] + ' ' + year;
  const frame = oblicua.create('frame', { name: title, x: at.x, y: at.y, width, height, cornerRadius: 20, fills: paint(WHITE) });
  const center = { textAlign: 'center', verticalAlign: 'center' };
  label(frame.id, title, { x: pad + 8, y: pad, width: cell * 7 - 16, height: 32 }, { fontSize: 20, fontWeight: 700, verticalAlign: 'center' }, '#231c2e');
  for (let i = 0; i < 7; i++) {
    label(frame.id, DAYS[(i + first) % 7], { x: pad + i * cell, y: 64, width: cell, height: 28 }, { ...center, fontSize: 12, fontWeight: 600 }, contrast(hexColor(color), WHITE) >= 4.5 ? color : '#6f6679');
  }
  for (let day = 1; day <= days; day++) {
    const slot = offset + day - 1, weekday = (slot + first) % 7;
    label(frame.id, String(day), { x: pad + (slot % 7) * cell, y: 96 + Math.floor(slot / 7) * cell, width: cell, height: cell }, { ...center, fontSize: 15 }, weekday === 0 || weekday === 6 ? '#6f6679' : '#231c2e');
  }
  finish(frame.id, 'Calendario de ' + title.toLowerCase() + ' creado');
};
`,
  html: `
<label class="field"><span class="label">Mes</span><input id="month" type="month" min="1900-01" max="2999-12"></label>
${pills('start', 'La semana empieza el', [
  ['monday', 'Lunes'],
  ['sunday', 'Domingo'],
])}
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#8b2cf5"></label>
<button class="primary" id="create">Crear el calendario</button>
`,
  script: `
  const now = new Date();
  $('month').value = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  $('create').onclick = () => send({ month: $('month').value, start: picked('start'), color: $('color').value });
`,
});
