import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import {
  Circle,
  Frame,
  Hand,
  type LucideIcon,
  MousePointer2,
  PenTool,
  Square,
  Type,
} from 'lucide-react';
import { create } from 'zustand';

export type ToolId = 'move' | 'frame' | 'rectangle' | 'ellipse' | 'pen' | 'text' | 'hand';

export interface ToolDefinition {
  id: ToolId;
  label: MessageDescriptor;
  /** Atajo estándar de la industria, para no romper la memoria muscular. */
  shortcut: string;
  Icon: LucideIcon;
}

/**
 * Herramientas del lienzo. En H0 solo existe la selección de herramienta;
 * su comportamiento sobre el lienzo llega en H4 (formas) y H8 (pluma).
 */
export const TOOLS: readonly ToolDefinition[] = [
  { id: 'move', label: msg`Mover`, shortcut: 'V', Icon: MousePointer2 },
  { id: 'frame', label: msg`Marco`, shortcut: 'F', Icon: Frame },
  { id: 'rectangle', label: msg`Rectángulo`, shortcut: 'R', Icon: Square },
  { id: 'ellipse', label: msg`Elipse`, shortcut: 'O', Icon: Circle },
  { id: 'pen', label: msg`Pluma`, shortcut: 'P', Icon: PenTool },
  { id: 'text', label: msg`Texto`, shortcut: 'T', Icon: Type },
  { id: 'hand', label: msg`Mano`, shortcut: 'H', Icon: Hand },
];

interface ToolState {
  active: ToolId;
  setActive: (tool: ToolId) => void;
}

/** Estado solo de interfaz: no forma parte del documento ni se sincroniza. */
export const useToolStore = create<ToolState>((set) => ({
  active: 'move',
  setActive: (tool) => set({ active: tool }),
}));
