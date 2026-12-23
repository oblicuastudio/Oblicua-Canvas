import { builtin, pills } from './kit';

/** Manchas y ondas: formas orgánicas al azar, con vista previa. */
export const organicShapes = builtin({
  id: 'manchas-ondas',
  name: 'Manchas y ondas',
  description: 'Formas orgánicas para fondos y separadores, siempre distintas.',
  size: [300, 408],
  code: `
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const point = (p) => (p && finite(p.x) && finite(p.y) ? { x: p.x, y: p.y } : { x: 0, y: 0 });
oblicua.ui.onmessage = (message) => {
  const points = Array.isArray(message.points) ? message.points.slice(0, 64) : [];
  if (points.length < 3) return;
  const width = clampInt(message.width, 10, 4000), height = clampInt(message.height, 10, 4000);
  const at = placeFor(width, height);
  const segments = points.map((p, i) => {
    const next = (i + 1) % points.length;
    return { start: i, end: next, tangentStart: point(p.out), tangentEnd: point(points[next].in) };
  });
  const shape = oblicua.create('vector', {
    name: message.shape === 'wave' ? 'Onda' : 'Mancha', x: at.x, y: at.y, width, height,
    network: { vertices: points.map(point), segments, regions: [{ loops: [segments.map((_, i) => i)] }] },
    fills: paint(isHex(message.color) ? message.color : '#8b2cf5'), strokes: [],
  });
  finish(shape.id, message.shape === 'wave' ? 'Onda creada' : 'Mancha creada');
};
`,
  html: `
${pills('shape', 'Forma', [
  ['blob', 'Mancha'],
  ['wave', 'Onda'],
])}
<svg id="preview" class="preview" height="140" role="img" aria-label="Vista previa de la forma"><path id="path"></path></svg>
<label class="line"><span class="label">Curvas</span><input id="count" type="range" min="3" max="12" value="6" style="accent-color:#8b2cf5"></label>
<label class="line"><span class="label">Contraste</span><input id="wild" type="range" min="1" max="10" value="5" style="accent-color:#8b2cf5"></label>
<label class="line"><span class="label">Color</span><input id="color" type="color" value="#8b2cf5"></label>
<div style="display:flex;gap:8px"><button id="again" style="flex:1">Otra</button><button class="primary" id="create" style="flex:1">Crear</button></div>
`,
  script: `
  let seeds = [];
  const again = () => { seeds = Array.from({ length: 24 }, () => Math.random()); draw(); };
  const smooth = (points, closed) => points.map((p, i) => {
    const n = points.length;
    const a = closed ? points[(i + n - 1) % n] : points[Math.max(0, i - 1)];
    const b = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
    const t = { x: (b.x - a.x) / 6, y: (b.y - a.y) / 6 };
    return { x: p.x, y: p.y, out: t, in: { x: -t.x, y: -t.y } };
  });
  const shape = () => {
    const count = Number($('count').value), wild = Number($('wild').value) / 10;
    if (picked('shape') === 'wave') {
      const width = 1440, height = 240;
      const crest = smooth(Array.from({ length: count + 1 }, (_, i) => ({ x: (width * i) / count, y: height * 0.75 * wild * seeds[i] })), false);
      const high = Math.min(...crest.map((p) => p.y));
      for (const p of crest) p.y -= high;
      delete crest[0].in;
      delete crest[count].out;
      return { shape: 'wave', width, height, points: [...crest, { x: width, y: height }, { x: 0, y: height }] };
    }
    const points = smooth(Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2, radius = 200 * (1 - wild * 0.6 * seeds[i]);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    }), true);
    // Se lleva al origen midiendo la curva, no solo sus vértices.
    const xs = [], ys = [];
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      for (let t = 0; t < 1; t += 0.05) {
        const u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        xs.push(w[0] * p.x + w[1] * (p.x + p.out.x) + w[2] * (q.x + q.in.x) + w[3] * q.x);
        ys.push(w[0] * p.y + w[1] * (p.y + p.out.y) + w[2] * (q.y + q.in.y) + w[3] * q.y);
      }
    });
    const left = Math.min(...xs), top = Math.min(...ys);
    for (const p of points) { p.x -= left; p.y -= top; }
    return { shape: 'blob', width: Math.max(...xs) - left, height: Math.max(...ys) - top, points };
  };
  const draw = () => {
    const { width, height, points } = shape();
    const zero = { x: 0, y: 0 };
    $('preview').setAttribute('viewBox', [-width * 0.05, -height * 0.08, width * 1.1, height * 1.16].join(' '));
    $('path').setAttribute('d', 'M' + points[0].x + ' ' + points[0].y + points.map((p, i) => {
      const q = points[(i + 1) % points.length], o = p.out || zero, n = q.in || zero;
      return 'C' + [p.x + o.x, p.y + o.y, q.x + n.x, q.y + n.y, q.x, q.y].join(' ');
    }).join('') + 'Z');
    $('path').setAttribute('fill', $('color').value);
  };
  for (const input of document.querySelectorAll('input')) input.oninput = draw;
  $('again').onclick = again;
  $('create').onclick = () => send({ ...shape(), color: $('color').value });
  again();
`,
});
