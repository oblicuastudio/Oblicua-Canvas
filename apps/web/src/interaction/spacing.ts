import {
  applyToPoint,
  boxInParent,
  type DocumentStore,
  type NodeId,
  type Rect,
  type Vec2,
} from '@oblicua-canvas/core';
import { type AutoLayout, isFrameLike, type LayoutChild } from '@oblicua-canvas/format';

/**
 * Espacios de un auto-layout sobre el lienzo (ADR 0091), como en Figma: con el marco elegido y el
 * puntero adentro, cada margen y cada espacio entre capas tiene una manija que se arrastra.
 */
export type PaddingSide = 'top' | 'right' | 'bottom' | 'left';
export type SpacingField = 'gap' | 'counterGap' | PaddingSide;

export interface SpacingZone {
  /** Identifica la zona mientras se arrastra ("gap:2"). */
  readonly key: string;
  readonly field: SpacingField;
  /** Eje en el que se arrastra. */
  readonly axis: 'x' | 'y';
  /** Hacia dónde crece al arrastrar: 1 a la derecha o abajo, -1 al revés. */
  readonly sign: 1 | -1;
  readonly value: number;
  /** El espacio, en las coordenadas del marco. */
  readonly rect: Rect;
}

interface Host {
  readonly layout?: AutoLayout;
  readonly layoutChild?: LayoutChild;
  readonly visible?: boolean;
  readonly size?: { width: number; height: number };
}

/** Con más capas que esto las manijas serían ruido (y calcularlas, trabajo de más). */
const MAX_GAPS = 60;

const start = (box: Rect, axis: 'x' | 'y') => box[axis];
const end = (box: Rect, axis: 'x' | 'y') => (axis === 'x' ? box.x + box.width : box.y + box.height);

/** Tramos ocupados en un eje, juntando los que se tocan. */
function bands(boxes: readonly Rect[], axis: 'x' | 'y'): { from: number; to: number }[] {
  const result: { from: number; to: number }[] = [];
  for (const box of [...boxes].sort((a, b) => start(a, axis) - start(b, axis))) {
    const last = result.at(-1);
    if (last && start(box, axis) < last.to - 0.01) last.to = Math.max(last.to, end(box, axis));
    else result.push({ from: start(box, axis), to: end(box, axis) });
  }
  return result;
}

export function spacingZones(doc: DocumentStore, id: NodeId): SpacingZone[] {
  if (!doc.has(id) || !isFrameLike(doc.typeOf(id))) return [];
  const { layout, size } = doc.require(id) as Host;
  if (!layout || !size) return [];
  const { width, height } = size;
  const { top, right, bottom, left } = layout.padding;
  const zones: SpacingZone[] = [
    ['top', 'y', 1, top, { x: 0, y: 0, width, height: top }] as const,
    ['right', 'x', -1, right, { x: width - right, y: 0, width: right, height }] as const,
    ['bottom', 'y', -1, bottom, { x: 0, y: height - bottom, width, height: bottom }] as const,
    ['left', 'x', 1, left, { x: 0, y: 0, width: left, height }] as const,
  ].map(([field, axis, sign, value, rect]) => ({ key: field, field, axis, sign, value, rect }));

  const children = doc.childrenOf(id);
  if (children.length > MAX_GAPS) return zones;
  const boxes = children.flatMap((child) => {
    const node = doc.require(child) as Host;
    if (node.visible === false || node.layoutChild?.absolute) return [];
    const box = boxInParent(doc, child);
    return box ? [box] : [];
  });
  if (boxes.length < 2) return zones;

  /** La franja entre `from` y `to`, que cruza `across`. */
  const strip = (
    field: 'gap' | 'counterGap',
    axis: 'x' | 'y',
    from: number,
    to: number,
    across: { from: number; to: number },
    index: string,
  ) => {
    const value = layout[field];
    let [at, span] = [from, to - from];
    if (layout.mode === 'grid') {
      // Lo que no llena su celda deja más lugar que el espacio: la franja va del lado de la celda
      // que sigue, o de la anterior, según cómo se alinean.
      const align = axis === 'x' ? layout.primaryAlign : layout.counterAlign;
      const slack = span - value;
      at += align === 'end' ? 0 : align === 'center' ? slack / 2 : slack;
      span = value;
    }
    const length = across.to - across.from;
    zones.push({
      key: `${field}:${index}`,
      field,
      axis,
      sign: 1,
      value,
      rect:
        axis === 'x'
          ? { x: at, y: across.from, width: span, height: length }
          : { x: across.from, y: at, width: length, height: span },
    });
  };
  const content = {
    x: { from: left, to: Math.max(left, width - right) },
    y: { from: top, to: Math.max(top, height - bottom) },
  };

  if (layout.mode === 'grid') {
    for (const [axis, field] of [
      ['x', 'gap'],
      ['y', 'counterGap'],
    ] as const) {
      const tracks = bands(boxes, axis);
      tracks.slice(1).forEach((track, i) => {
        const before = tracks[i] as { to: number };
        strip(field, axis, before.to, track.from, content[axis === 'x' ? 'y' : 'x'], String(i));
      });
    }
    return zones;
  }
  // Repartido ("Auto"): el espacio es el que sobra, no se elige.
  const spread = layout.primaryAlign === 'space-between';
  const main = layout.mode === 'horizontal' ? 'x' : 'y';
  const cross = main === 'x' ? 'y' : 'x';
  if (!layout.wrap) {
    if (spread) return zones;
    boxes.slice(1).forEach((box, i) => {
      const before = boxes[i] as Rect;
      strip('gap', main, end(before, main), start(box, main), content[cross], String(i));
    });
    return zones;
  }
  // Envuelto: el espacio va entre los de cada línea y el otro, entre líneas.
  const lines = bands(boxes, cross);
  lines.forEach((line, row) => {
    const inside = boxes.filter(
      (box) => start(box, cross) >= line.from - 0.01 && end(box, cross) <= line.to + 0.01,
    );
    if (!spread) {
      inside.slice(1).forEach((box, i) => {
        const before = inside[i] as Rect;
        strip('gap', main, end(before, main), start(box, main), line, `${row}-${i}`);
      });
    }
    const next = lines[row + 1];
    if (next) strip('counterGap', cross, line.to, next.from, content[main], String(row));
  });
  return zones;
}

/** Medidas de la manija, en píxeles de pantalla. */
const HANDLE_LENGTH = 16;
/** Un margen chico pondría su manija encima de la de redimensionar. */
const EDGE_ROOM = 14;
const REACH = 5;
/** Lado mínimo del marco en pantalla para mostrar las manijas. */
const MIN_SIDE = 72;

/** Centro de la manija de una zona, en las coordenadas del marco. */
function handleCenter(zone: SpacingZone, zoom: number): Vec2 {
  const { rect } = zone;
  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const room = EDGE_ROOM / zoom;
  switch (zone.field) {
    case 'top':
      return { ...center, y: Math.max(center.y, room) };
    case 'left':
      return { ...center, x: Math.max(center.x, room) };
    case 'bottom':
      return { ...center, y: Math.min(center.y, rect.y + rect.height - room) };
    case 'right':
      return { ...center, x: Math.min(center.x, rect.x + rect.width - room) };
    default:
      return center;
  }
}

/** Los extremos de la manija: una raya cruzada a la dirección en que se arrastra. */
export function spacingHandle(zone: SpacingZone, zoom: number): [Vec2, Vec2] {
  const center = handleCenter(zone, zoom);
  const across = zone.axis === 'x' ? zone.rect.height : zone.rect.width;
  const half = Math.min(HANDLE_LENGTH / zoom, across * 0.6) / 2;
  return zone.axis === 'x'
    ? [
        { x: center.x, y: center.y - half },
        { x: center.x, y: center.y + half },
      ]
    : [
        { x: center.x - half, y: center.y },
        { x: center.x + half, y: center.y },
      ];
}

/** ¿El marco se ve bastante grande como para mostrar las manijas? */
export function roomForSpacing(size: { width: number; height: number }, zoom: number): boolean {
  return size.width * zoom >= MIN_SIDE && size.height * zoom >= MIN_SIDE / 2;
}

/** La zona cuya manija está bajo el punto (en las coordenadas del marco). */
export function spacingAt(
  zones: readonly SpacingZone[],
  point: Vec2,
  zoom: number,
): SpacingZone | undefined {
  const reach = REACH / zoom;
  let best: { zone: SpacingZone; distance: number } | undefined;
  for (const zone of zones) {
    const [from, to] = spacingHandle(zone, zoom);
    const dx = Math.max(from.x - point.x, 0, point.x - to.x);
    const dy = Math.max(from.y - point.y, 0, point.y - to.y);
    const distance = Math.hypot(dx, dy);
    if (distance <= reach && (!best || distance < best.distance)) best = { zone, distance };
  }
  return best?.zone;
}

const OPPOSITE: Record<PaddingSide, PaddingSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/**
 * Lo que cambia al arrastrar una zona `delta` unidades. Con Alt también el margen de enfrente y con
 * Alt+Mayús los cuatro; con Mayús sola, de a 10 (como en Figma).
 */
export function spacingPatch(
  zone: SpacingZone,
  delta: number,
  keys: { alt: boolean; shift: boolean },
): { value: number; patch: Record<string, unknown> } {
  const raw = zone.value + delta * zone.sign;
  const step = keys.shift && !keys.alt ? 10 : 1;
  const value = Math.max(0, Math.round(raw / step) * step);
  if (zone.field === 'gap' || zone.field === 'counterGap') {
    return { value, patch: { [zone.field]: value } };
  }
  const padding: Partial<Record<PaddingSide, number>> = { [zone.field]: value };
  if (keys.alt) padding[OPPOSITE[zone.field]] = value;
  if (keys.alt && keys.shift)
    Object.assign(padding, { top: value, right: value, bottom: value, left: value });
  return { value, patch: { padding } };
}

/** Las esquinas de una zona, llevadas a la página. */
export function zoneCorners(zone: SpacingZone, toPage: Parameters<typeof applyToPoint>[0]): Vec2[] {
  const { x, y, width, height } = zone.rect;
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ].map((corner) => applyToPoint(toPage, corner));
}
