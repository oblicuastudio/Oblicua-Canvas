import { applyToPoint, invert, type NodeId, type Vec2 } from '@oblicua-canvas/core';
import { isFrameLike } from '@oblicua-canvas/format';
import {
  distanceToPath,
  ellipsePath,
  pointInEllipse,
  pointInPath,
  pointInRoundedRect,
  roundedRectPath,
} from '@oblicua-canvas/vector';
import type { Scene } from './scene';
import type { SceneItem } from './types';

/**
 * Nodos cuya forma está bajo el punto (en coordenadas de la página), del de más arriba
 * al de más abajo. `tolerance` (en unidades de la página) agranda trazos y líneas, para
 * poder tomarlos aunque sean finos. Quedan afuera los nodos ocultos o bloqueados (también
 * por un ancestro) y lo que un marco recorta.
 *
 * Los grupos no tienen forma propia: se llega a ellos por sus hijos. Las secciones tampoco se
 * toman por su fondo (como en Figma: se eligen por su nombre); ver `sectionsAt`.
 */
export function hitTest(scene: Scene, page: NodeId, point: Vec2, tolerance = 0): NodeId[] {
  const candidates = scene.query(page, {
    x: point.x - tolerance,
    y: point.y - tolerance,
    width: tolerance * 2,
    height: tolerance * 2,
  });
  const hits = candidates.filter((id) => {
    const item = scene.get(id);
    return (
      item !== undefined &&
      item.type !== 'section' &&
      reachable(scene, item, point) &&
      hitsItem(item, point, tolerance)
    );
  });
  return sortTopmostFirst(scene, page, hits);
}

/** Secciones que contienen el punto, de la más profunda a la de afuera. */
export function sectionsAt(scene: Scene, page: NodeId, point: Vec2): NodeId[] {
  const hits = scene.query(page, { x: point.x, y: point.y, width: 0, height: 0 }).filter((id) => {
    const item = scene.get(id);
    return (
      item?.type === 'section' &&
      reachable(scene, item, point) &&
      hitsItem({ ...item, fills: AREA }, point)
    );
  });
  return sortTopmostFirst(scene, page, hits);
}

/** ¿El punto toca la forma propia del nodo (relleno, área o trazo)? */
export function hitsItem(item: SceneItem, point: Vec2, tolerance = 0): boolean {
  const geometry = item.geometry;
  const toLocal = invert(item.worldTransform);
  if (!geometry || !toLocal || !item.box) return false;
  const local = applyToPoint(toLocal, point);
  // La tolerancia se pasa al espacio local con la escala media de la transformación.
  const scale = Math.sqrt(Math.abs(toLocal[0] * toLocal[3] - toLocal[1] * toLocal[2]));
  const slack = tolerance * scale;
  const stroke = item.stroke;
  const strokeReach = stroke
    ? stroke.align === 'center'
      ? stroke.weight / 2
      : stroke.align === 'outside'
        ? stroke.weight
        : 0
    : 0;

  // Marcos y textos se toman por toda su caja.
  if (isFrameLike(item.type) || item.type === 'text' || item.type === 'sticky') {
    const { width, height } = item.box;
    const radii = geometry.kind === 'rect' ? geometry.radii : ([0, 0, 0, 0] as const);
    if (pointInRoundedRect(width, height, radii, local)) return true;
    const outline = roundedRectPath(width, height, radii);
    return distanceToPath(outline, local) <= strokeReach + slack;
  }

  const hasArea = item.fills.length > 0 || !stroke;
  switch (geometry.kind) {
    case 'rect': {
      const { width, height, radii } = geometry;
      if (hasArea && pointInRoundedRect(width, height, radii, local)) return true;
      return distanceToPath(roundedRectPath(width, height, radii), local) <= strokeReach + slack;
    }
    case 'ellipse': {
      const { width, height } = geometry;
      if (hasArea && pointInEllipse(width, height, local)) return true;
      return distanceToPath(ellipsePath(width, height), local) <= strokeReach + slack;
    }
    case 'path': {
      if (hasArea) {
        for (const area of geometry.fill) {
          if (pointInPath(area.commands, area.fillRule, local)) return true;
        }
      }
      const reach = stroke ? Math.max(strokeReach, stroke.weight / 2) : 0;
      // Un conector es una línea fina: se toma con un poco de margen, como en FigJam.
      if (item.type === 'connector')
        return distanceToPath(geometry.outline, local) <= reach + slack + 5 * scale;
      return distanceToPath(geometry.outline, local) <= reach + slack;
    }
  }
}

/**
 * El nodo y sus ancestros se ven, no están bloqueados y nada recorta el punto: ni un marco,
 * ni una máscara (que tampoco se toma en el lienzo, como en Figma), ni el resultado de una
 * operación booleana (sus hijos solo se toman donde se ve la forma).
 */
function reachable(scene: Scene, item: SceneItem, point: Vec2): boolean {
  if (!item.visible || item.locked || item.isMask) return false;
  if (!insideMask(scene, item, point)) return false;
  for (let parent = scene.get(item.parent); parent; parent = scene.get(parent.parent)) {
    if (!parent.visible || parent.locked) return false;
    if (parent.clipsContent && !insideClip(parent, point)) return false;
    if (parent.type === 'boolean' && !hitsItem(parent, point)) return false;
    if (!insideMask(scene, parent, point)) return false;
  }
  return true;
}

/** Si una máscara de abajo recorta al nodo, ¿el punto cae dentro de ella? */
function insideMask(scene: Scene, item: SceneItem, point: Vec2): boolean {
  const container = scene.get(item.parent);
  const siblings = container?.children ?? scene.page(item.parent)?.children ?? [];
  const index = siblings.indexOf(item.id);
  for (let i = index - 1; i >= 0; i--) {
    const sibling = scene.get(siblings[i] as NodeId);
    if (!sibling?.isMask || !sibling.visible) continue;
    return maskContains(scene, sibling, point);
  }
  return true;
}

const AREA: SceneItem['fills'] = [
  { kind: 'solid', color: { r: 0, g: 0, b: 0, a: 1 }, opacity: 1, blendMode: 'normal' },
];

/** La forma de la máscara (o la de sus hijos, si es un grupo) contiene el punto. */
function maskContains(scene: Scene, mask: SceneItem, point: Vec2): boolean {
  // Se toma por toda su forma, tenga o no relleno.
  if (mask.geometry) return hitsItem({ ...mask, fills: AREA }, point);
  return mask.children.some((child) => {
    const item = scene.get(child);
    return item?.visible === true && maskContains(scene, item, point);
  });
}

function insideClip(frame: SceneItem, point: Vec2): boolean {
  const toLocal = invert(frame.worldTransform);
  if (!toLocal || !frame.box) return false;
  const radii = frame.geometry?.kind === 'rect' ? frame.geometry.radii : ([0, 0, 0, 0] as const);
  return pointInRoundedRect(frame.box.width, frame.box.height, radii, applyToPoint(toLocal, point));
}

/** Ordena por orden de pintado, de arriba hacia abajo. */
export function sortTopmostFirst(scene: Scene, page: NodeId, ids: readonly NodeId[]): NodeId[] {
  const paths = new Map(ids.map((id) => [id, paintPath(scene, page, id)] as const));
  return [...ids].sort((a, b) => comparePaths(paths.get(b) ?? [], paths.get(a) ?? []));
}

function paintPath(scene: Scene, page: NodeId, id: NodeId): number[] {
  const path: number[] = [];
  let current = scene.get(id);
  while (current) {
    const siblings =
      current.parent === page
        ? (scene.page(page)?.children ?? [])
        : (scene.get(current.parent)?.children ?? []);
    path.push(siblings.indexOf(current.id));
    current = current.parent === page ? undefined : scene.get(current.parent);
  }
  return path.reverse();
}

function comparePaths(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const diff = (a[i] as number) - (b[i] as number);
    if (diff !== 0) return diff;
  }
  return a.length - b.length;
}
