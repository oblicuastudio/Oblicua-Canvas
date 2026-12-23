import { builtin } from './kit';

/** Código QR (ISO/IEC 18004): modo de bytes, corrección M, versiones 1 a 20. */
export const qrCode = builtin({
  id: 'codigo-qr',
  name: 'Código QR',
  description: 'Convierte un enlace o un texto en un QR vectorial, listo para imprimir.',
  size: [300, 272],
  code: `
/* Por versión, con corrección M: bytes de corrección por bloque y cantidad de bloques. */
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const MAX_VERSION = 20;

const utf8 = (text) => [...unescape(encodeURIComponent(text))].map((c) => c.charCodeAt(0));
const alignments = (version) => {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const last = version * 4 + 10;
  const step = Math.ceil((last - 6) / (count - 1) / 2) * 2;
  const list = [6];
  for (let pos = last; list.length < count; pos -= step) list.splice(1, 0, pos);
  return list;
};
const rawBytes = (version) => {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const n = Math.floor(version / 7) + 2;
    bits -= (25 * n - 10) * n - 55;
    if (version >= 7) bits -= 36;
  }
  return Math.floor(bits / 8);
};
const multiply = (x, y) => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};
const divisor = (degree) => {
  const result = Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = multiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = multiply(root, 2);
  }
  return result;
};
const remainder = (data, div) => {
  const result = Array(div.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    div.forEach((c, i) => { result[i] ^= multiply(c, factor); });
  }
  return result;
};
const encode = (text) => {
  const bytes = utf8(text);
  let version = 1;
  const capacity = (v) => rawBytes(v) - EC[v] * BLOCKS[v];
  const needed = (v) => 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
  while (version <= MAX_VERSION && needed(version) > capacity(version) * 8) version++;
  if (version > MAX_VERSION) return null;

  const bits = [];
  const append = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  append(4, 4);
  append(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) append(byte, 8);
  const total = capacity(version) * 8;
  append(0, Math.min(4, total - bits.length));
  append(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < total; pad ^= 0xec ^ 0x11) append(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // Bloques con su corrección, intercalados.
  const raw = rawBytes(version), count = BLOCKS[version], ec = EC[version];
  const short = count - (raw % count), shortLength = Math.floor(raw / count);
  const div = divisor(ec);
  const blocks = [];
  for (let i = 0, k = 0; i < count; i++) {
    const part = data.slice(k, k + shortLength - ec + (i < short ? 0 : 1));
    k += part.length;
    const check = remainder(part, div);
    if (i < short) part.push(-1);
    blocks.push(part.concat(check));
  }
  const words = [];
  for (let i = 0; i < blocks[0].length; i++) for (const block of blocks) if (block[i] !== -1) words.push(block[i]);

  // Dibujo fijo: guías, buscadores, alineación, formato y versión.
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, dark) => { grid[y][x] = dark; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  }
  const align = alignments(version), end = align.length - 1;
  align.forEach((cx, i) => align.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === end) || (i === end && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = (mask) => {
    let rem = mask;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const value = ((mask << 10) | rem) ^ 0x5412;
    const bit = (i) => ((value >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const value = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3), b = Math.floor(i / 3), dark = ((value >>> i) & 1) !== 0;
      set(a, b, dark); set(b, a, dark);
    }
  }

  // Datos en zigzag, de derecha a izquierda.
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - v : v;
      if (!fixed[y][x] && index < words.length * 8) {
        grid[y][x] = ((words[index >>> 3] >>> (7 - (index & 7))) & 1) !== 0;
        index++;
      }
    }
  }
  const masks = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const toggle = (mask) => {
    const test = masks[mask];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && test(x, y)) grid[y][x] = !grid[y][x];
  };
  const penalty = () => {
    let score = 0, dark = 0;
    const line = (at) => {
      let run = 1, text = at(0) ? '1' : '0';
      for (let i = 1; i <= size; i++) {
        if (i < size) text += at(i) ? '1' : '0';
        if (i < size && at(i) === at(i - 1)) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      for (const pattern of ['10111010000', '00001011101']) {
        for (let from = text.indexOf(pattern); from !== -1; from = text.indexOf(pattern, from + 1)) score += 40;
      }
    };
    for (let i = 0; i < size; i++) { line((x) => grid[i][x]); line((y) => grid[y][i]); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const c = grid[y][x];
      if (c) dark++;
      if (x < size - 1 && y < size - 1 && c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) score += 3;
    }
    return score + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
  };
  let best = 0, lowest = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    toggle(mask); format(mask);
    const score = penalty();
    if (score < lowest) { lowest = score; best = mask; }
    toggle(mask);
  }
  toggle(best); format(best);
  return grid;
};

/* El contorno de los módulos oscuros: un solo vector, sin rendijas entre cuadrados. */
const outline = (grid, scale) => {
  const size = grid.length;
  const dark = (x, y) => x >= 0 && y >= 0 && x < size && y < size && grid[y][x];
  const edges = new Map();
  const add = (x1, y1, x2, y2) => {
    const key = x1 + ',' + y1;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push([x2, y2]);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!dark(x, y)) continue;
    if (!dark(x, y - 1)) add(x, y, x + 1, y);
    if (!dark(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!dark(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!dark(x - 1, y)) add(x, y + 1, x, y);
  }
  const vertices = [], segments = [], loops = [];
  for (const [key, exits] of edges) {
    while (exits.length > 0) {
      const start = key.split(',').map(Number);
      const points = [start];
      let next = exits.pop();
      while (next[0] !== start[0] || next[1] !== start[1]) {
        points.push(next);
        next = edges.get(next[0] + ',' + next[1]).pop();
      }
      // Solo las esquinas: los puntos intermedios de un lado recto no aportan.
      const corners = points.filter((p, i) => {
        const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length];
        return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
      });
      const first = vertices.length, loop = [];
      corners.forEach(([x, y], i) => {
        vertices.push({ x: x * scale, y: y * scale });
        loop.push(segments.length);
        segments.push({ start: first + i, end: first + ((i + 1) % corners.length) });
      });
      loops.push(loop);
    }
  }
  return { vertices, segments, regions: [{ windingRule: 'evenodd', loops }] };
};

oblicua.ui.onmessage = (message) => {
  const text = String(message.text || '').trim();
  if (!text) return oblicua.notify('Escribe un enlace o un texto', { error: true });
  const grid = encode(text);
  if (!grid) return oblicua.notify('Es demasiado largo para un QR: prueba con un enlace más corto', { error: true });
  const color = isHex(message.color) ? message.color : '#000000';
  if (contrast(hexColor(color), WHITE) < 3) {
    return oblicua.notify('Ese color es muy claro: el QR no se leería', { error: true });
  }
  const size = clampInt(message.size, 64, 4096);
  // Alrededor van 4 módulos en blanco: sin ese margen, muchos lectores no lo encuentran.
  const scale = size / (grid.length + 8);
  const at = placeFor(size, size);
  const frame = oblicua.create('frame', { name: 'Código QR', x: at.x, y: at.y, width: size, height: size, fills: paint(WHITE) });
  const side = grid.length * scale;
  oblicua.create('vector', {
    name: text.slice(0, 80), x: 4 * scale, y: 4 * scale, width: side, height: side,
    network: outline(grid, scale), fills: paint(color), strokes: [],
    constraints: { horizontal: 'scale', vertical: 'scale' },
  }, { parent: frame.id });
  finish(frame.id, 'Código QR creado');
};
`,
  html: `
<label class="field"><span class="label">Enlace o texto</span><textarea id="text" rows="3" placeholder="https://"></textarea></label>
<label class="line"><span class="label">Tamaño</span><input id="size" type="number" min="64" max="4096" value="320"></label>
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#000000"></label>
<button class="primary" id="create">Crear el QR</button>
`,
  script: `
  $('create').onclick = () => send({ text: $('text').value, size: $('size').value, color: $('color').value });
`,
});
