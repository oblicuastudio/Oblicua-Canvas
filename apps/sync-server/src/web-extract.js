// Extractor de páginas web (H37, ADR 0053). El servidor lo evalúa dentro de la página, en
// Chromium: `extractPage()` devuelve un árbol JSON con cajas, textos, imágenes y vectores en
// coordenadas de la página, que `@oblicua-canvas/import-web` convierte en capas.
// biome-ignore-all lint: corre dentro de la página que se importa, sin módulos ni tipos
async function extractPage() {
  const SX = window.scrollX;
  const SY = window.scrollY;
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  const colorCache = new Map();
  /** Cualquier color CSS (oklch, oklab, rgb, nombres) a sRGB 0..1. */
  function color(value) {
    if (!value || value === 'none') return undefined;
    if (colorCache.has(value)) return colorCache.get(value);
    pctx.clearRect(0, 0, 1, 1);
    pctx.fillStyle = '#000';
    pctx.fillStyle = value;
    pctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pctx.getImageData(0, 0, 1, 1).data;
    const result =
      a === 0 ? { r: 0, g: 0, b: 0, a: 0 } : { r: r / 255, g: g / 255, b: b / 255, a: a / 255 };
    colorCache.set(value, result);
    return result;
  }
  /** Separa por comas de primer nivel (fuera de paréntesis). */
  function splitTop(text, sep = ',') {
    const parts = [];
    let depth = 0;
    let current = '';
    for (const ch of text) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === sep && depth === 0) {
        parts.push(current.trim());
        current = '';
      } else current += ch;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
  }
  /** Una parada de color: "rgb(...) 40%" o "transparent". */
  function parseStop(text) {
    const m =
      text.match(/^(.*\))\s*([-\d.]+%)?\s*([-\d.]+%)?$/) ||
      text.match(/^(\S+)\s*([-\d.]+%)?\s*([-\d.]+%)?$/);
    if (!m) return undefined;
    const c = color(m[1]);
    if (!c) return undefined;
    return { color: c, position: m[2] !== undefined ? Number.parseFloat(m[2]) / 100 : undefined };
  }
  function fillPositions(stops) {
    const n = stops.length;
    if (n === 0) return stops;
    if (stops[0].position === undefined) stops[0].position = 0;
    if (stops[n - 1].position === undefined) stops[n - 1].position = 1;
    for (let i = 1; i < n - 1; i++) {
      if (stops[i].position !== undefined) continue;
      let j = i;
      while (stops[j].position === undefined) j++;
      const a = stops[i - 1].position;
      const b = stops[j].position;
      for (let k = i; k < j; k++) stops[k].position = a + ((b - a) * (k - i + 1)) / (j - i + 1);
    }
    return stops.map((s) => ({ color: s.color, position: Math.min(1, Math.max(0, s.position)) }));
  }
  /** Fondos CSS (degradados e imágenes) a pinturas; el primero de CSS es el de arriba. */
  function parseBackgrounds(image, w, h) {
    if (!image || image === 'none') return [];
    const layers = splitTop(image);
    const paints = [];
    for (const layer of layers) {
      const lm = layer.match(/^(repeating-)?(linear|radial)-gradient\((.*)\)$/s);
      if (lm) {
        const args = splitTop(lm[3]);
        let angle = 180;
        let radial = {
          shape: 'ellipse',
          cx: 0.5,
          cy: 0.5,
          size: 'farthest-corner',
          rx: undefined,
          ry: undefined,
        };
        const first = args[0];
        let stopsArgs = args;
        if (lm[2] === 'linear') {
          if (/deg|turn|rad/.test(first) && !first.includes('(')) {
            angle = first.endsWith('turn')
              ? Number.parseFloat(first) * 360
              : first.endsWith('rad')
                ? (Number.parseFloat(first) * 180) / Math.PI
                : Number.parseFloat(first);
            stopsArgs = args.slice(1);
          } else if (first.startsWith('to ')) {
            const dir = first.slice(3);
            const map = {
              top: 0,
              right: 90,
              bottom: 180,
              left: 270,
              'top right': 45,
              'right top': 45,
              'bottom right': 135,
              'right bottom': 135,
              'bottom left': 225,
              'left bottom': 225,
              'top left': 315,
              'left top': 315,
            };
            angle = map[dir] ?? 180;
            stopsArgs = args.slice(1);
          }
        } else if (!/^(rgb|rgba|oklch|oklab|hsl|#|transparent|color\()/.test(first)) {
          const at = first.match(
            /at\s+([-\d.]+(?:%|px)|left|center|right)\s*([-\d.]+(?:%|px)|top|center|bottom)?/,
          );
          const pos = (v, axis) => {
            if (!v) return 0.5;
            if (v.endsWith('%')) return Number.parseFloat(v) / 100;
            if (v.endsWith('px')) return Number.parseFloat(v) / (axis === 'x' ? w : h);
            return { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 }[v] ?? 0.5;
          };
          if (at) {
            radial.cx = pos(at[1], 'x');
            radial.cy = pos(at[2] ?? 'center', 'y');
          }
          if (/circle/.test(first)) radial.shape = 'circle';
          const sizes = first.replace(/at .*/, '').match(/([\d.]+)(px|%)/g);
          if (sizes) {
            const toNorm = (s, total) =>
              s.endsWith('%') ? Number.parseFloat(s) / 100 : Number.parseFloat(s) / total;
            radial.rx = toNorm(sizes[0], w);
            radial.ry = sizes[1]
              ? toNorm(sizes[1], h)
              : radial.shape === 'circle'
                ? Number.parseFloat(sizes[0]) / h
                : radial.rx;
          } else if (/closest-side/.test(first)) radial.size = 'closest-side';
          else if (/farthest-side/.test(first)) radial.size = 'farthest-side';
          else if (/closest-corner/.test(first)) radial.size = 'closest-corner';
          stopsArgs = args.slice(1);
        }
        const stops = fillPositions(stopsArgs.map(parseStop).filter(Boolean));
        if (stops.length < 2) continue;
        if (lm[2] === 'linear') {
          const t = (angle * Math.PI) / 180;
          const dx = Math.sin(t);
          const dy = -Math.cos(t);
          const L = Math.abs(w * dx) + Math.abs(h * dy);
          const sx = 0.5 - (dx * L) / 2 / w;
          const sy = 0.5 - (dy * L) / 2 / h;
          const ex = 0.5 + (dx * L) / 2 / w;
          const ey = 0.5 + (dy * L) / 2 / h;
          const Dx = ex - sx;
          const Dy = ey - sy;
          const c = (-Dy * h) / w;
          const d = (Dx * w) / h;
          paints.push({
            type: 'linear-gradient',
            stops,
            transform: [Dx, Dy, c, d, sx - c / 2, sy - d / 2],
          });
        } else {
          let { cx, cy, rx, ry } = radial;
          if (rx === undefined) {
            const fx = Math.max(cx, 1 - cx);
            const fy = Math.max(cy, 1 - cy);
            const nx = Math.min(cx, 1 - cx);
            const ny = Math.min(cy, 1 - cy);
            if (radial.size === 'closest-side') {
              rx = nx;
              ry = ny;
            } else if (radial.size === 'farthest-side') {
              rx = fx;
              ry = fy;
            } else if (radial.size === 'closest-corner') {
              rx = nx * Math.SQRT2;
              ry = ny * Math.SQRT2;
            } else {
              rx = fx * Math.SQRT2;
              ry = fy * Math.SQRT2;
            }
            if (radial.shape === 'circle') {
              const r = Math.max(rx * w, ry * h);
              rx = r / w;
              ry = r / h;
            }
          }
          paints.push({
            type: 'radial-gradient',
            stops,
            transform: [2 * rx, 0, 0, 2 * ry, cx - rx, cy - ry],
          });
        }
        continue;
      }
      const um = layer.match(/^url\(["']?(.*?)["']?\)$/);
      if (um) {
        try {
          paints.push({ type: 'image-url', url: new URL(um[1], location.href).href });
        } catch {}
      }
    }
    return paints.reverse();
  }
  function parseShadows(text) {
    if (!text || text === 'none') return [];
    return splitTop(text)
      .map((part) => {
        const inset = /\binset\b/.test(part);
        const cm = part.match(
          /(rgba?\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|color\([^)]*\)|#[0-9a-f]+)/i,
        );
        const rest = part
          .replace(cm ? cm[0] : '', '')
          .replace('inset', '')
          .trim()
          .split(/\s+/)
          .map((v) => Number.parseFloat(v));
        return {
          inset,
          color: color(cm ? cm[0] : 'black'),
          x: rest[0] || 0,
          y: rest[1] || 0,
          blur: rest[2] || 0,
          spread: rest[3] || 0,
        };
      })
      .filter((s) => s.color && s.color.a > 0);
  }
  const blurOf = (text) => {
    const m = text && text.match(/blur\(([\d.]+)px\)/);
    return m ? Number.parseFloat(m[1]) : 0;
  };
  const radiusOf = (cs, w, h) => {
    const one = (v, total) =>
      v.endsWith('%') ? (Number.parseFloat(v) / 100) * total : Number.parseFloat(v) || 0;
    const corner = (v) => one(v.split(' ')[0], Math.min(w, h));
    const r = [
      cs.borderTopLeftRadius,
      cs.borderTopRightRadius,
      cs.borderBottomRightRadius,
      cs.borderBottomLeftRadius,
    ].map(corner);
    const max = Math.min(w, h) / 2;
    return r.map((v) => Math.min(v, max));
  };

  // ── Imágenes ───────────────────────────────────────────────────────────────
  /** Dirección completa de una imagen (el servidor la baja después). */
  function imageSource(url) {
    try {
      return { kind: 'url', value: new URL(url, location.href).href };
    } catch {
      return undefined;
    }
  }
  function rasterize(source, w, h, scale = 2) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    const ctx = c.getContext('2d');
    try {
      ctx.drawImage(source, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    } catch {
      return undefined;
    }
  }

  // ── Vectores ───────────────────────────────────────────────────────────────
  const num = (el, name) => Number.parseFloat(el.getAttribute(name) || '0') || 0;
  function shapeD(el) {
    switch (el.tagName.toLowerCase()) {
      case 'path':
        return el.getAttribute('d');
      case 'rect': {
        const x = num(el, 'x'),
          y = num(el, 'y'),
          w = num(el, 'width'),
          h = num(el, 'height');
        let rx = num(el, 'rx') || num(el, 'ry');
        rx = Math.min(rx, w / 2, h / 2);
        if (!rx) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
        return `M${x + rx} ${y}H${x + w - rx}A${rx} ${rx} 0 0 1 ${x + w} ${y + rx}V${y + h - rx}A${rx} ${rx} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${rx} 0 0 1 ${x} ${y + h - rx}V${y + rx}A${rx} ${rx} 0 0 1 ${x + rx} ${y}Z`;
      }
      case 'circle':
      case 'ellipse': {
        const cx = num(el, 'cx'),
          cy = num(el, 'cy');
        const rx = el.tagName === 'circle' ? num(el, 'r') : num(el, 'rx');
        const ry = el.tagName === 'circle' ? num(el, 'r') : num(el, 'ry');
        return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
      }
      case 'line':
        return `M${num(el, 'x1')} ${num(el, 'y1')}L${num(el, 'x2')} ${num(el, 'y2')}`;
      case 'polyline':
      case 'polygon': {
        const pts = (el.getAttribute('points') || '')
          .trim()
          .split(/[\s,]+/)
          .map(Number);
        let d = '';
        for (let i = 0; i + 1 < pts.length; i += 2)
          d += `${i === 0 ? 'M' : 'L'}${pts[i]} ${pts[i + 1]}`;
        return el.tagName === 'polygon' ? `${d}Z` : d;
      }
    }
    return undefined;
  }
  function paintOf(value, svg) {
    if (!value || value === 'none') return undefined;
    const ref = value.match(/url\("?#([^")]+)"?\)/);
    if (ref) {
      const grad = svg.querySelector(`#${CSS.escape(ref[1])}`);
      const stops = grad ? [...grad.querySelectorAll('stop')] : [];
      if (stops.length === 0) return undefined;
      const cs = stops.map((stop) => {
        const sc = getComputedStyle(stop);
        const c = color(sc.stopColor) || { r: 0, g: 0, b: 0, a: 0 };
        return { ...c, a: c.a * (Number.parseFloat(sc.stopOpacity) || 1) };
      });
      const avg = (k) => cs.reduce((sum, c) => sum + c[k], 0) / cs.length;
      return { r: avg('r'), g: avg('g'), b: avg('b'), a: avg('a') };
    }
    return color(value);
  }
  function extractSvg(svg) {
    const shapes = [];
    for (const el of svg.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon')) {
      if (el.closest('defs, clipPath, mask, symbol, pattern, marker')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const d = shapeD(el);
      if (!d) continue;
      const m = el.getScreenCTM();
      if (!m) continue;
      const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      const fill = paintOf(cs.fill, svg);
      const stroke = paintOf(cs.stroke, svg);
      const opacity =
        (Number.parseFloat(cs.opacity) || 1) * (Number.parseFloat(cs.fillOpacity) || 1);
      if (!fill && !stroke) continue;
      shapes.push({
        d,
        m: [m.a, m.b, m.c, m.d, m.e + SX, m.f + SY],
        fill: fill && fill.a > 0 ? { ...fill, a: fill.a * opacity } : undefined,
        stroke:
          stroke && stroke.a > 0
            ? { ...stroke, a: stroke.a * (Number.parseFloat(cs.strokeOpacity) || 1) }
            : undefined,
        sw: (Number.parseFloat(cs.strokeWidth) || 1) * scale,
        cap: cs.strokeLinecap,
        join: cs.strokeLinejoin,
        rule: cs.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
      });
    }
    return shapes;
  }

  // ── Textos ─────────────────────────────────────────────────────────────────
  function textOf(node, cs) {
    const raw = node.textContent;
    const pre = /pre/.test(cs.whiteSpace);
    const text = pre ? raw : raw.replace(/\s+/g, ' ');
    if (!text.trim()) return undefined;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (rects.length === 0) return undefined;
    // Cortes de línea reales: palabra por palabra, por la altura de su primer rectángulo.
    const lines = [];
    const boxes = [];
    let lineBox;
    let current = '';
    let lastTop;
    const tokens = text.split(/(\s+)/);
    let offset = 0;
    const source = raw;
    // Mapa de índice en `text` a índice en `raw` (los espacios colapsados).
    const map = [];
    {
      let i = 0;
      let j = 0;
      while (j < source.length) {
        if (!pre && /\s/.test(source[j])) {
          map[i] = j;
          while (j < source.length && /\s/.test(source[j])) j++;
          i++;
        } else {
          map[i++] = j++;
        }
      }
      map[i] = source.length;
    }
    for (const token of tokens) {
      const start = offset;
      offset += token.length;
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        current += ' ';
        continue;
      }
      const r = document.createRange();
      r.setStart(node, map[start]);
      r.setEnd(node, map[offset] ?? source.length);
      const box = r.getClientRects()[0];
      const top = box ? Math.round(box.top) : lastTop;
      if (lastTop !== undefined && top !== undefined && Math.abs(top - lastTop) > 2) {
        lines.push(current.trim());
        boxes.push(lineBox);
        lineBox = undefined;
        current = '';
      }
      current += token;
      if (top !== undefined) lastTop = top;
      for (const b of r.getClientRects()) {
        if (b.width <= 0) continue;
        if (Math.abs(Math.round(b.top) - (lastTop ?? b.top)) > 2) continue;
        lineBox = lineBox
          ? {
              l: Math.min(lineBox.l, b.left),
              t: Math.min(lineBox.t, b.top),
              r: Math.max(lineBox.r, b.right),
              b: Math.max(lineBox.b, b.bottom),
            }
          : { l: b.left, t: b.top, r: b.right, b: b.bottom };
      }
    }
    lines.push(current.trim());
    boxes.push(lineBox);
    const perLine = lines
      .map((text, i) => ({ text, box: boxes[i] }))
      .filter((line) => line.text !== '' && line.box)
      .map((line) => ({
        text: line.text,
        x: line.box.l + SX,
        y: line.box.t + SY,
        w: line.box.r - line.box.l,
        h: line.box.b - line.box.t,
      }));
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.right));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    return {
      lines: lines.filter((l) => l !== ''),
      perLine,
      x: left + SX,
      y: top + SY,
      w: right - left,
      h: bottom - top,
    };
  }
  function fontOf(cs, el) {
    const size = Number.parseFloat(cs.fontSize);
    const lh = cs.lineHeight === 'normal' ? size * 1.2 : Number.parseFloat(cs.lineHeight);
    const ls = cs.letterSpacing === 'normal' ? 0 : Number.parseFloat(cs.letterSpacing);
    // Texto con degradado: background-clip: text en el elemento o un ancestro cercano.
    let gradient;
    let holder = el;
    for (let i = 0; i < 3 && holder; i++, holder = holder.parentElement) {
      const hcs = getComputedStyle(holder);
      if (
        (hcs.backgroundClip === 'text' || hcs.webkitBackgroundClip === 'text') &&
        hcs.backgroundImage !== 'none'
      ) {
        const r = holder.getBoundingClientRect();
        gradient = {
          paints: parseBackgrounds(hcs.backgroundImage, r.width, r.height),
          box: { x: r.left + SX, y: r.top + SY, w: r.width, h: r.height },
        };
        break;
      }
    }
    return {
      family: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
      size,
      weight: Number.parseInt(cs.fontWeight, 10) || 400,
      italic: cs.fontStyle === 'italic',
      lineHeight: lh,
      letterSpacing: ls,
      align: ['center', 'right', 'end'].includes(cs.textAlign)
        ? cs.textAlign === 'end'
          ? 'right'
          : cs.textAlign
        : 'left',
      transform: cs.textTransform,
      decoration: cs.textDecorationLine,
      color: color(cs.color),
      gradient,
    };
  }

  // ── Árbol ──────────────────────────────────────────────────────────────────
  const SKIP = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'HEAD',
    'META',
    'LINK',
    'BR',
    'IFRAME',
  ]);
  let counter = 0;
  function visibleBox(r) {
    return r.width > 0.5 && r.height > 0.5;
  }
  function srOnly(cs, r) {
    return (
      (cs.position === 'absolute' && r.width <= 1 && r.height <= 1) ||
      cs.clip === 'rect(0px, 0px, 0px, 0px)'
    );
  }
  function pseudo(el, which, rect) {
    const ps = getComputedStyle(el, which);
    if (!ps || ps.content === 'none' || ps.display === 'none') return undefined;
    const bg = color(ps.backgroundColor);
    const hasBg = (bg && bg.a > 0) || ps.backgroundImage !== 'none';
    const hasBorder = Number.parseFloat(ps.borderTopWidth) > 0 && ps.borderTopStyle !== 'none';
    if (!hasBg && !hasBorder) return undefined;
    if (ps.position !== 'absolute' && ps.position !== 'fixed') return undefined;
    const px = (v) => (v === 'auto' ? undefined : Number.parseFloat(v));
    let left = px(ps.left),
      right = px(ps.right),
      top = px(ps.top),
      bottom = px(ps.bottom);
    let w = px(ps.width),
      h = px(ps.height);
    if (w === undefined || Number.isNaN(w)) w = rect.width - (left ?? 0) - (right ?? 0);
    if (h === undefined || Number.isNaN(h)) h = rect.height - (top ?? 0) - (bottom ?? 0);
    if (left === undefined) left = right !== undefined ? rect.width - right - w : 0;
    if (top === undefined) top = bottom !== undefined ? rect.height - bottom - h : 0;
    if (w <= 0 || h <= 0) return undefined;
    return box(
      ps,
      { left: rect.left + left, top: rect.top + top, width: w, height: h },
      `${el.tagName.toLowerCase()}${which}`,
      [],
    );
  }
  function box(cs, r, name, children) {
    const w = r.width;
    const h = r.height;
    const bg = color(cs.backgroundColor);
    const clipText = cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text';
    const fills = clipText
      ? []
      : [
          ...(bg && bg.a > 0 ? [{ type: 'solid', color: bg }] : []),
          ...parseBackgrounds(cs.backgroundImage, w, h).reverse().reverse(),
        ];
    // parseBackgrounds ya devuelve de abajo hacia arriba; el color de fondo va debajo de todo.
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({
      w:
        cs[`border${s}Style`] === 'none' || cs[`border${s}Style`] === 'hidden'
          ? 0
          : Number.parseFloat(cs[`border${s}Width`]) || 0,
      c: color(cs[`border${s}Color`]),
    }));
    const uniform = sides.every(
      (s) =>
        s.w === sides[0].w &&
        s.c &&
        sides[0].c &&
        JSON.stringify(s.c) === JSON.stringify(sides[0].c),
    );
    return {
      k: 'box',
      id: ++counter,
      name,
      x: r.left + SX,
      y: r.top + SY,
      w,
      h,
      fills,
      radius: radiusOf(cs, w, h),
      stroke:
        uniform && sides[0].w > 0 && sides[0].c.a > 0
          ? { color: sides[0].c, width: sides[0].w }
          : undefined,
      sides: uniform ? undefined : sides.map((s) => (s.w > 0 && s.c && s.c.a > 0 ? s : undefined)),
      shadows: parseShadows(cs.boxShadow),
      blur: blurOf(cs.filter),
      backdrop: blurOf(cs.backdropFilter || cs.webkitBackdropFilter),
      opacity: Number.parseFloat(cs.opacity),
      clip:
        cs.overflowX !== 'visible' ||
        cs.overflowY !== 'visible' ||
        (cs.clipPath !== 'none' && false),
      children,
    };
  }
  const GROUPS = new Set([
    'HEADER',
    'NAV',
    'SECTION',
    'FOOTER',
    'ARTICLE',
    'A',
    'BUTTON',
    'DETAILS',
    'UL',
    'OL',
    'FORM',
  ]);
  /** Rotación de una transformación CSS: ángulo y caja sin rotar (centrada en el rect). */
  function rotationOf(el, cs, r) {
    let angle = 0;
    let scale = 1;
    if (cs.rotate && cs.rotate !== 'none') {
      const deg = cs.rotate.match(/(-?[\d.]+)deg/);
      if (deg) angle += (Number.parseFloat(deg[1]) * Math.PI) / 180;
    }
    const m = cs.transform && cs.transform.match(/matrix\(([^)]+)\)/);
    if (m) {
      const [a, b] = m[1].split(',').map(Number);
      angle += Math.atan2(b, a);
      scale = Math.hypot(a, b);
    }
    if (Math.abs(angle) < 0.002) return undefined;
    const w = (el.offsetWidth || r.width) * scale;
    const h = (el.offsetHeight || r.height) * scale;
    return { angle, cx: r.left + r.width / 2 + SX, cy: r.top + r.height / 2 + SY, w, h };
  }
  function nameOf(el) {
    const label = el.getAttribute('aria-label') || el.getAttribute('alt');
    if (label) return label.slice(0, 60);
    if (el.tagName === 'A' || el.tagName === 'BUTTON') {
      const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
      return `${el.tagName === 'A' ? 'Enlace' : 'Botón'} ${t}`.trim().slice(0, 60);
    }
    if (el.tagName === 'DETAILS') {
      const summary = el.querySelector('summary');
      return `Pregunta ${(summary?.innerText || '').trim()}`.slice(0, 60);
    }
    const heading = el.querySelector && el.querySelector('h1, h2, h3');
    if (heading && ['SECTION', 'HEADER', 'FOOTER', 'NAV', 'ARTICLE'].includes(el.tagName))
      return `${el.tagName.toLowerCase()} · ${heading.textContent.trim().slice(0, 50)}`;
    return el.tagName.toLowerCase();
  }
  async function walk(el, out) {
    if (SKIP.has(el.tagName)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return;
    const opacity = Number.parseFloat(cs.opacity);
    if (opacity === 0) return;
    const r = el.getBoundingClientRect();
    if (srOnly(cs, r)) return;
    const tag = el.tagName;
    if (tag === 'svg' || el instanceof SVGSVGElement) {
      if (!visibleBox(r)) return;
      const shapes = extractSvg(el);
      if (shapes.length)
        out.push({
          k: 'vector',
          id: ++counter,
          name: nameOf(el) === 'svg' ? 'Ícono' : nameOf(el),
          x: r.left + SX,
          y: r.top + SY,
          w: r.width,
          h: r.height,
          shapes,
          opacity,
        });
      return;
    }
    if (tag === 'IMG') {
      if (!visibleBox(r)) return;
      const src = el.currentSrc || el.src;
      let source = imageSource(src);
      if (/\.svg(\?|$)/i.test(src) || (source && /\.svg$/i.test(source.value))) {
        const data = rasterize(el, r.width, r.height, 3);
        source = data ? { kind: 'data', value: data } : source;
      }
      let rot = rotationOf(el, cs, r);
      for (let up = el.parentElement, i = 0; !rot && up && i < 3; up = up.parentElement, i++) {
        const ur = up.getBoundingClientRect();
        // Solo si el ancestro envuelve a la imagen (una tarjeta girada), no una sección entera.
        if (ur.width * ur.height > r.width * r.height * 2.5) break;
        const found = rotationOf(up, getComputedStyle(up), ur);
        if (found) rot = { ...found, w: el.offsetWidth || found.w, h: el.offsetHeight || found.h };
      }
      out.push({
        k: 'image',
        id: ++counter,
        name: el.alt || 'Imagen',
        x: r.left + SX,
        y: r.top + SY,
        w: r.width,
        h: r.height,
        rot,
        source,
        fit: cs.objectFit,
        position: cs.objectPosition,
        radius: radiusOf(cs, el.offsetWidth || r.width, el.offsetHeight || r.height),
        opacity,
      });
      return;
    }
    if (tag === 'VIDEO') {
      if (!visibleBox(r)) return;
      const poster = el.getAttribute('poster');
      const source = poster
        ? imageSource(poster)
        : { kind: 'data', value: rasterize(el, r.width, r.height, 1.5) };
      out.push({
        k: 'image',
        id: ++counter,
        name: 'Video',
        x: r.left + SX,
        y: r.top + SY,
        w: r.width,
        h: r.height,
        source,
        fit: cs.objectFit,
        position: cs.objectPosition,
        radius: radiusOf(cs, r.width, r.height),
        opacity,
      });
      return;
    }
    if (tag === 'CANVAS') {
      if (!visibleBox(r)) return;
      let data;
      try {
        data = el.toDataURL('image/png');
      } catch {}
      if (data)
        out.push({
          k: 'image',
          id: ++counter,
          name: 'Lienzo',
          x: r.left + SX,
          y: r.top + SY,
          w: r.width,
          h: r.height,
          source: { kind: 'data', value: data },
          fit: 'fill',
          radius: [0, 0, 0, 0],
          opacity,
        });
      return;
    }
    const node = visibleBox(r) ? box(cs, r, nameOf(el), []) : undefined;
    if (node) {
      const rot = rotationOf(el, cs, r);
      if (rot) {
        node.rot = rot;
        node.radius = radiusOf(cs, rot.w, rot.h);
      }
    }
    if (node && GROUPS.has(tag) && r.width * r.height > 64) node.group = true;
    const target = node && (node.clip || node.group) ? node.children : out;
    if (node) {
      const before = pseudo(el, '::before', r);
      const hasOwn =
        node.fills.length > 0 ||
        node.stroke ||
        (node.sides && node.sides.some(Boolean)) ||
        node.shadows.length > 0 ||
        node.backdrop > 0 ||
        node.clip;
      if (hasOwn || before || node.group) out.push(node);
      if (before) (node.clip || node.group ? node.children : out).push(before);
      node.keep = hasOwn;
    }
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = textOf(child, cs);
        if (t) target.push({ k: 'text', id: ++counter, ...t, font: fontOf(cs, el), opacity });
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const before = target.length;
        await walk(child, target);
        if (opacity < 1 && target === out)
          for (let i = before; i < target.length; i++)
            target[i].opacity = (target[i].opacity ?? 1) * opacity;
      }
    }
    if (node) {
      const after = pseudo(el, '::after', r);
      if (after) target.push(after);
      if (!node.keep && node.children.length === 0) {
        const index = out.indexOf(node);
        if (index >= 0) out.splice(index, 1);
      }
      delete node.keep;
    }
  }
  const root = [];
  await walk(document.body, root);
  const body = getComputedStyle(document.body);
  return {
    url: location.href,
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    background:
      color(body.backgroundColor) ||
      color(getComputedStyle(document.documentElement).backgroundColor),
    nodes: root,
  };
}
