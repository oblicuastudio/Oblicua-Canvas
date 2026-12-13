import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ShapeKind } from '@oblicua-canvas/core';
import {
  Circle,
  Frame,
  Hand,
  Hash,
  type LucideIcon,
  MessageCircle,
  MousePointer2,
  PenTool,
  Shapes,
  Spline,
  Square,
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
  | 'rectangle'
  | 'ellipse'
  | 'pen'
  | 'text'
  | 'hand'
  | 'comment';

export interface ToolDefinition {
  id: ToolId;
  label: MessageDescriptor;
  /** Atajo estándar de la industria, para no romper la memoria muscular. */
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
  { id: 'ellipse', label: msg`Elipse`, shortcut: 'O', Icon: Circle },
  // Pizarra: R dibuja un cuadrado y O un círculo (ver setActive), como en FigJam.
  { id: 'shape', label: msg`Forma con texto`, shortcut: 'R', Icon: Shapes },
  { id: 'connector', label: msg`Conector`, shortcut: 'X', Icon: Spline },
  { id: 'pen', label: msg`Pluma`, shortcut: 'P', Icon: PenTool },
  { id: 'text', label: msg`Texto`, shortcut: 'T', Icon: Type },
  { id: 'hand', label: msg`Mano`, shortcut: 'H', Icon: Hand },
  { id: 'comment', label: msg`Comentar`, shortcut: 'C', Icon: MessageCircle },
];

/** Las únicas herramientas que sirven con un enlace de solo lectura (como en Figma). */
export const READ_ONLY_TOOLS: readonly ToolId[] = ['move', 'hand', 'comment'];

interface ToolState {
  active: ToolId;
  /** La forma que dibuja la herramienta Forma con texto (ADR 0064). */
  shapeKind: ShapeKind;
  /** Documento de solo lectura: solo se puede mover y desplazar (H19). */
  readOnly: boolean;
  /** Las herramientas del modo del editor (ADR 0062): las demás no se ofrecen ni se eligen. */
  allowed: readonly ToolId[];
  setActive: (tool: ToolId) => void;
  setShapeKind: (shape: ShapeKind) => void;
  setReadOnly: (readOnly: boolean) => void;
  setAllowed: (tools: readonly ToolId[]) => void;
}

/** Estado solo de interfaz: no forma parte del documento ni se sincroniza. */
export const useToolStore = create<ToolState>((set, get) => ({
  active: 'move',
  shapeKind: 'square',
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
    set({ active: tool });
  },
  setShapeKind: (shapeKind) => set({ shapeKind, active: 'shape' }),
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
