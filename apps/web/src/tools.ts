import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ShapeKind, Stamp } from '@oblicua-canvas/core';
import {
  Circle,
  Frame,
  Hand,
  Hash,
  Hexagon,
  type LucideIcon,
  MessageCircle,
  Minus,
  MousePointer2,
  PenLine,
  PenTool,
  Shapes,
  Spline,
  Square,
  Stamp as StampIcon,
  Star,
  StickyNote,
  Type,
} from 'lucide-react';
import { create } from 'zustand';

export type ToolId =
  | 'move'
  | 'frame'
  | 'section'
  | 'sticky'
  | 'shape'
  | 'connector'
  | 'marker'
  | 'stamp'
  | 'rectangle'
  | 'line'
  | 'ellipse'
  | 'polygon'
  | 'star'
  | 'pen'
  | 'text'
  | 'hand'
  | 'comment';

export interface ToolDefinition {
  id: ToolId;
  label: MessageDescriptor;
  /** Atajo estándar de la industria, para no romper la memoria muscular (vacío: sin atajo). */
  shortcut: string;
  /** El atajo va con Mayús (Sección: Mayús+S). */
  shift?: boolean;
  Icon: LucideIcon;
}

/**
 * Herramientas del lienzo. En H0 solo existe la selección de herramienta;
 * su comportamiento sobre el lienzo llega en H4 (formas) y H8 (pluma).
 */
export const TOOLS: readonly ToolDefinition[] = [
  { id: 'move', label: msg`Mover`, shortcut: 'V', Icon: MousePointer2 },
  { id: 'frame', label: msg`Marco`, shortcut: 'F', Icon: Frame },
  { id: 'section', label: msg`Sección`, shortcut: 'S', shift: true, Icon: Hash },
  { id: 'sticky', label: msg`Nota adhesiva`, shortcut: 'S', Icon: StickyNote },
  { id: 'rectangle', label: msg`Rectángulo`, shortcut: 'R', Icon: Square },
  { id: 'line', label: msg`Línea`, shortcut: 'L', Icon: Minus },
  { id: 'ellipse', label: msg`Elipse`, shortcut: 'O', Icon: Circle },
  { id: 'polygon', label: msg`Polígono`, shortcut: '', Icon: Hexagon },
  { id: 'star', label: msg`Estrella`, shortcut: '', Icon: Star },
  // Pizarra: R dibuja un cuadrado y O un círculo (ver setActive), como en FigJam.
  { id: 'shape', label: msg`Forma con texto`, shortcut: 'R', Icon: Shapes },
  { id: 'connector', label: msg`Conector`, shortcut: 'X', Icon: Spline },
  { id: 'marker', label: msg`Lapicera`, shortcut: 'M', Icon: PenLine },
  { id: 'stamp', label: msg`Sello`, shortcut: 'E', Icon: StampIcon },
  { id: 'pen', label: msg`Pluma`, shortcut: 'P', Icon: PenTool },
  { id: 'text', label: msg`Texto`, shortcut: 'T', Icon: Type },
  { id: 'hand', label: msg`Mano`, shortcut: 'H', Icon: Hand },
  { id: 'comment', label: msg`Comentar`, shortcut: 'C', Icon: MessageCircle },
];

/** Lo que hace la Lapicera (ADR 0066): dibujar, resaltar o borrar trazos. */
export type DrawMode = 'marker' | 'highlighter' | 'eraser';

/** Colores de la lapicera y del resaltador, a la vista en sus opciones. */
export const MARKER_COLORS = [
  { r: 0.11, g: 0.1, b: 0.14, a: 1 },
  { r: 0.9, g: 0.25, b: 0.22, a: 1 },
  { r: 0.18, g: 0.45, b: 0.95, a: 1 },
  { r: 0.1, g: 0.62, b: 0.38, a: 1 },
] as const;
export const HIGHLIGHTER_COLORS = [
  { r: 1, g: 0.86, b: 0.2, a: 1 },
  { r: 0.45, g: 0.9, b: 0.45, a: 1 },
  { r: 1, g: 0.5, b: 0.75, a: 1 },
  { r: 0.4, g: 0.8, b: 1, a: 1 },
] as const;
/** Grosores: fino, medio y grueso (el resaltador, más ancho). */
export const MARKER_WEIGHTS = [2, 4, 8] as const;
export const HIGHLIGHTER_WEIGHTS = [12, 20, 32] as const;

/** Las formas de Diseño: en la barra van en un solo botón, el de la última usada (como Figma). */
export const SHAPE_TOOLS: readonly ToolId[] = ['rectangle', 'line', 'ellipse', 'polygon', 'star'];

/** Las únicas herramientas que sirven con un enlace de solo lectura (como en Figma). */
export const READ_ONLY_TOOLS: readonly ToolId[] = ['move', 'hand', 'comment'];

interface ToolState {
  active: ToolId;
  /** La forma que dibuja la herramienta Forma con texto (ADR 0064). */
  shapeKind: ShapeKind;
  /** La última forma de Diseño elegida: la que muestra su botón en la barra. */
  lastShape: ToolId;
  /**
   * Las formas de Diseño a la vista debajo de la barra: solo al elegir su botón en la barra
   * (con los atajos, como en Figma, no aparecen y no tapan el lienzo).
   */
  shapesOpen: boolean;
  openShapes: (tool: ToolId) => void;
  /** Lapicera (ADR 0066): qué hace, y el color y grosor elegidos (por posición). */
  drawMode: DrawMode;
  markerColor: number;
  highlighterColor: number;
  markerWeight: number;
  /** El sello que pone la herramienta Sello. */
  stamp: Stamp;
  /** Documento de solo lectura: solo se puede mover y desplazar (H19). */
  readOnly: boolean;
  /** Las herramientas del modo del editor (ADR 0062): las demás no se ofrecen ni se eligen. */
  allowed: readonly ToolId[];
  setActive: (tool: ToolId) => void;
  setShapeKind: (shape: ShapeKind) => void;
  setDrawing: (
    changes: Partial<
      Pick<ToolState, 'drawMode' | 'markerColor' | 'highlighterColor' | 'markerWeight'>
    >,
  ) => void;
  setStamp: (stamp: Stamp) => void;
  setReadOnly: (readOnly: boolean) => void;
  setAllowed: (tools: readonly ToolId[]) => void;
}

/** Estado solo de interfaz: no forma parte del documento ni se sincroniza. */
export const useToolStore = create<ToolState>((set, get) => ({
  active: 'move',
  shapeKind: 'square',
  lastShape: 'rectangle',
  shapesOpen: false,
  drawMode: 'marker',
  markerColor: 0,
  highlighterColor: 0,
  markerWeight: 1,
  stamp: 'like',
  readOnly: false,
  allowed: TOOLS.map((tool) => tool.id),
  setActive: (tool) => {
    if (get().readOnly && !READ_ONLY_TOOLS.includes(tool)) return;
    // En la Pizarra, R y O dibujan formas con texto (como en FigJam).
    if (!get().allowed.includes(tool) && get().allowed.includes('shape')) {
      if (tool === 'rectangle' || tool === 'ellipse') {
        set({ active: 'shape', shapeKind: tool === 'rectangle' ? 'square' : 'ellipse' });
      }
      return;
    }
    if (!get().allowed.includes(tool)) return;
    set(
      SHAPE_TOOLS.includes(tool)
        ? { active: tool, lastShape: tool, shapesOpen: false }
        : { active: tool, shapesOpen: false },
    );
  },
  openShapes: (tool) => {
    get().setActive(tool);
    if (get().active === tool) set({ shapesOpen: true });
  },
  setShapeKind: (shapeKind) => set({ shapeKind, active: 'shape' }),
  setDrawing: (changes) => set({ ...changes, active: 'marker' }),
  setStamp: (stamp) => set({ stamp, active: 'stamp' }),
  setAllowed: (allowed) =>
    set((state) => ({
      allowed,
      active: allowed.includes(state.active) ? state.active : 'move',
    })),
  setReadOnly: (readOnly) =>
    set((state) => ({
      readOnly,
      active: readOnly && !READ_ONLY_TOOLS.includes(state.active) ? 'move' : state.active,
    })),
}));
