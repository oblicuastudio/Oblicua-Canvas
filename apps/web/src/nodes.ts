import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import {
  type CreateNodeArgs,
  createNode,
  type NodeId,
  SECTION_COLOR,
  type Session,
  SHAPE_FILLS,
  SHAPE_SIZE,
  STICKY_COLORS,
} from '@oblicua-canvas/core';
import type { NodeType } from '@oblicua-canvas/format';
import {
  Circle,
  Component,
  Diamond,
  Frame,
  Group,
  Hash,
  Hexagon,
  LayoutGrid,
  type LucideIcon,
  Minus,
  PenTool,
  Shapes,
  Spline,
  Square,
  SquaresUnite,
  Star,
  StickyNote,
  Type,
} from 'lucide-react';
import type { ToolId } from './tools';

/** Nombre visible y ícono de cada tipo de nodo de escena. */
export const NODE_KINDS: Partial<Record<NodeType, { label: MessageDescriptor; Icon: LucideIcon }>> =
  {
    section: { label: msg`Sección`, Icon: Hash },
    sticky: { label: msg`Nota`, Icon: StickyNote },
    shapeWithText: { label: msg`Forma con texto`, Icon: Shapes },
    connector: { label: msg`Conector`, Icon: Spline },
    frame: { label: msg`Marco`, Icon: Frame },
    component: { label: msg`Componente`, Icon: Component },
    componentSet: { label: msg`Conjunto de componentes`, Icon: LayoutGrid },
    instance: { label: msg`Instancia`, Icon: Diamond },
    group: { label: msg`Grupo`, Icon: Group },
    boolean: { label: msg`Operación booleana`, Icon: SquaresUnite },
    rectangle: { label: msg`Rectángulo`, Icon: Square },
    ellipse: { label: msg`Elipse`, Icon: Circle },
    polygon: { label: msg`Polígono`, Icon: Hexagon },
    star: { label: msg`Estrella`, Icon: Star },
    line: { label: msg`Línea`, Icon: Minus },
    vector: { label: msg`Vector`, Icon: PenTool },
    text: { label: msg`Texto`, Icon: Type },
  };

export type CreatableKind =
  | 'frame'
  | 'section'
  | 'sticky'
  | 'shapeWithText'
  | 'rectangle'
  | 'line'
  | 'ellipse'
  | 'polygon'
  | 'star'
  | 'text';

/** Herramientas que crean un nodo con un clic en el lienzo. */
export const CREATION_TOOLS: Partial<Record<ToolId, CreatableKind>> = {
  frame: 'frame',
  section: 'section',
  sticky: 'sticky',
  shape: 'shapeWithText',
  rectangle: 'rectangle',
  line: 'line',
  ellipse: 'ellipse',
  polygon: 'polygon',
  star: 'star',
  text: 'text',
};

/** Tamaño de una forma creada con un clic (sin arrastrar). */
export const DEFAULT_SIZES: Readonly<Record<CreatableKind, { width: number; height: number }>> = {
  frame: { width: 200, height: 150 },
  section: { width: 640, height: 480 },
  sticky: { width: 240, height: 240 },
  shapeWithText: { width: SHAPE_SIZE, height: SHAPE_SIZE },
  rectangle: { width: 100, height: 100 },
  line: { width: 100, height: 0 },
  ellipse: { width: 100, height: 100 },
  polygon: { width: 100, height: 100 },
  star: { width: 100, height: 100 },
  text: { width: 100, height: 24 },
};

const GRAY = { r: 0.851, g: 0.851, b: 0.851, a: 1 };
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const solid = (color: typeof GRAY) => [{ type: 'solid' as const, color }];

const luminance = (color: { r: number; g: number; b: number }) =>
  0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;

/**
 * Color de un texto nuevo que se lea sobre lo que tiene detrás: el relleno sólido del marco (o
 * sección) que lo contiene o, sobre la página, el lienzo (claro en la Pizarra). Negro sobre
 * claro, blanco sobre oscuro.
 */
export function readableInk(
  session: Session,
  parent: NodeId,
): { r: number; g: number; b: number; a: number } {
  const doc = session.doc;
  for (
    let current: NodeId | undefined = parent;
    current !== undefined;
    current = doc.parentOf(current)
  ) {
    const node = doc.get(current);
    if (!node) break;
    if (node.type === 'page') {
      const background =
        node.mode === 'whiteboard' ? { r: 0.96, g: 0.96, b: 0.97 } : node.background;
      return luminance(background) > 0.5 ? { ...BLACK } : { ...WHITE };
    }
    if ('fills' in node) {
      const solid = [...node.fills]
        .reverse()
        .find((paint) => paint.type === 'solid' && paint.visible && paint.opacity > 0.5);
      if (solid?.type === 'solid' && solid.color.a > 0.5) {
        return luminance(solid.color) > 0.5 ? { ...BLACK } : { ...WHITE };
      }
    }
  }
  return { ...BLACK };
}

/** "Rectángulo 3": el tipo más uno por encima de los que ya hay en el documento. */
export function nextName(session: Session, type: NodeType, label: string): string {
  let count = 0;
  for (const id of session.doc.ids()) if (session.doc.typeOf(id) === type) count++;
  return `${label} ${count + 1}`;
}

/** Valores iniciales de un nodo creado con un clic en (x, y) de la página. */
export function creationArgs(
  kind: CreatableKind,
  x: number,
  y: number,
  name: string,
  text: string,
): CreateNodeArgs {
  const transform = [1, 0, 0, 1, x, y] as [number, number, number, number, number, number];
  switch (kind) {
    case 'frame':
      return {
        type: 'frame',
        props: { name, transform, size: DEFAULT_SIZES.frame, fills: solid(WHITE) },
      };
    case 'sticky':
      return {
        type: 'sticky',
        props: {
          name,
          transform,
          size: DEFAULT_SIZES.sticky,
          fills: solid(STICKY_COLORS.yellow),
        },
      };
    case 'shapeWithText':
      // Solo para dibujar arrastrando: al soltar se crea con su texto (createShapeWithText).
      return {
        type: 'shapeWithText',
        props: {
          name,
          transform,
          size: DEFAULT_SIZES.shapeWithText,
          fills: solid(SHAPE_FILLS.violet),
          strokes: solid({ r: 0.11, g: 0.1, b: 0.14, a: 1 }),
          strokeWeight: 2,
        },
      };
    case 'section':
      return {
        type: 'section',
        props: { name, transform, size: DEFAULT_SIZES.section, fills: solid(SECTION_COLOR) },
      };
    case 'rectangle':
      return {
        type: 'rectangle',
        props: { name, transform, size: DEFAULT_SIZES.rectangle, fills: solid(GRAY) },
      };
    case 'ellipse':
      return {
        type: 'ellipse',
        props: { name, transform, size: DEFAULT_SIZES.ellipse, fills: solid(GRAY) },
      };
    case 'polygon':
      return {
        type: 'polygon',
        props: { name, transform, size: DEFAULT_SIZES.polygon, fills: solid(GRAY) },
      };
    case 'star':
      return {
        type: 'star',
        props: { name, transform, size: DEFAULT_SIZES.star, fills: solid(GRAY) },
      };
    case 'line':
      // Sin relleno, con un trazo (el color, el que se lee sobre el fondo: ver la interacción).
      return {
        type: 'line',
        props: {
          name,
          transform,
          size: DEFAULT_SIZES.line,
          fills: [],
          strokes: solid(BLACK),
          strokeWeight: 1,
        },
      };
    case 'text':
      return {
        type: 'text',
        props: {
          name,
          transform,
          size: DEFAULT_SIZES.text,
          fills: solid(BLACK),
          characters: text,
        },
      };
  }
}

export function createAt(
  session: Session,
  kind: CreatableKind,
  x: number,
  y: number,
  label: string,
  text: string,
): NodeId {
  return session.execute(
    createNode,
    creationArgs(kind, Math.round(x), Math.round(y), nextName(session, kind, label), text),
  );
}
