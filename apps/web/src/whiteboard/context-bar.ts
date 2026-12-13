import { type NodeId, type Session, unionRects } from '@oblicua-canvas/core';
import type { NodeType } from '@oblicua-canvas/format';
import { type Camera, pageToScreen } from '@oblicua-canvas/renderer/camera';
import type { PathCommand } from '@oblicua-canvas/vector';

/** Alto de la barra flotante de arriba: una barra contextual más arriba quedaría tapada. */
const TOP_LIMIT = 72;

/**
 * Las piezas de la Pizarra de un tipo que muestra una barra contextual: las elegidas, o la del
 * texto que se está escribiendo. Vacío si lo elegido mezcla otros tipos, y mientras se dibuja o
 * se arrastra (como en FigJam: la barra no tapa el gesto ni se queda con el puntero).
 */
export function boardTargets(
  session: Session,
  type: NodeType,
  selection: readonly NodeId[],
  editing: NodeId | undefined,
): NodeId[] {
  const doc = session.doc;
  if (session.gestureActive) return [];
  const ids: NodeId[] = [];
  const add = (id: NodeId | undefined) => {
    if (id === undefined || !doc.has(id)) return;
    if (doc.typeOf(id) === type) ids.push(id);
    else {
      const parent = doc.parentOf(id);
      if (parent !== undefined && doc.typeOf(parent) === type) ids.push(parent);
    }
  };
  if (editing) add(editing);
  else for (const id of selection) add(id);
  const unique = [...new Set(ids)];
  if (unique.length === 0 || session.readOnly) return [];
  if (!editing && unique.length !== selection.length) return [];
  return unique;
}

/**
 * Dónde va la barra contextual (ADR 0063): centrada arriba de lo elegido o, si ahí la taparía
 * la barra flotante, abajo.
 */
export function contextBarPlacement(
  session: Session,
  camera: Camera,
  ids: readonly NodeId[],
): { left: number; top: number; below: boolean } | undefined {
  const doc = session.doc;
  const box = unionRects(ids.map((id) => doc.worldBounds(id)).filter((rect) => rect !== undefined));
  if (!box) return undefined;
  const top = pageToScreen(camera, { x: box.x + box.width / 2, y: box.y });
  const bottom = pageToScreen(camera, { x: box.x + box.width / 2, y: box.y + box.height });
  // Deja lugar para el "+" de crear conectado (ADR 0065).
  const gap = 42;
  const below = top.y - gap - 46 < TOP_LIMIT;
  return { left: top.x, top: below ? bottom.y + gap : top.y - gap, below };
}

/** Un color del documento (0 a 1) como color de CSS. */
export function cssColor(color: { r: number; g: number; b: number }): string {
  return `rgb(${Math.round(color.r * 255)} ${Math.round(color.g * 255)} ${Math.round(color.b * 255)})`;
}

/** Comandos de trazado como el atributo `d` de un `<path>` de SVG. */
export function svgPath(commands: readonly PathCommand[]): string {
  return commands
    .map((command) =>
      command[0] === 'Z'
        ? 'Z'
        : `${command[0]}${command
            .slice(1)
            .map((value) => Math.round((value as number) * 100) / 100)
            .join(' ')}`,
    )
    .join(' ');
}
