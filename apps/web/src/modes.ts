import { type Session, updateNodes } from '@oblicua-canvas/core';
import { create } from 'zustand';
import { setDevMode, useDevMode } from './devmode/devmode';
import { useDocumentVersion, useSelection } from './document';
import type { ToolId } from './tools';

/**
 * Modos del editor (ADR 0062), en la barra flotante de arriba: Diseño, Prototipo, Desarrollo y
 * Pizarra. Diseño y Prototipo son de la interfaz; Desarrollo es el modo desarrollador (H22); la
 * Pizarra es de la página (`page.mode`, formato 1.12), así una página de ideas se abre igual
 * para todos.
 */
export type EditorMode = 'design' | 'prototype' | 'dev' | 'whiteboard';

interface ModeState {
  /** Con el modo Prototipo, el panel de la derecha muestra las interacciones. */
  prototype: boolean;
}

export const useModeStore = create<ModeState>(() => ({ prototype: false }));

/**
 * Herramientas de cada modo: la barra flotante cambia de tamaño con ellas. Prototipo y
 * Desarrollo solo miran y comentan; la Pizarra suma sus propias piezas en los próximos hitos.
 */
export const MODE_TOOLS: Readonly<Record<EditorMode, readonly ToolId[]>> = {
  design: [
    'move',
    'frame',
    'section',
    'rectangle',
    'line',
    'ellipse',
    'polygon',
    'star',
    'pen',
    'text',
    'hand',
    'comment',
  ],
  prototype: ['move', 'hand', 'comment'],
  dev: ['move', 'hand', 'comment'],
  whiteboard: [
    'move',
    'sticky',
    'shape',
    'connector',
    'marker',
    'stamp',
    'section',
    'text',
    'hand',
    'comment',
  ],
};

/** Color del lienzo en el modo Pizarra (claro, con puntos). */
export const WHITEBOARD_CANVAS = { r: 0.965, g: 0.961, b: 0.973, a: 1 };

export function isWhiteboardPage(session: Session | undefined, page?: string): boolean {
  if (!session) return false;
  const node = session.doc.get(page ?? session.currentPage);
  return node?.type === 'page' && node.mode === 'whiteboard';
}

/** El modo de ahora: el modo desarrollador manda, después la página, después la interfaz. */
export function currentMode(session: Session | undefined): EditorMode {
  if (useDevMode.getState().active) return 'dev';
  if (isWhiteboardPage(session)) return 'whiteboard';
  return useModeStore.getState().prototype ? 'prototype' : 'design';
}

/** El modo de ahora, al día con la página y los cambios. */
export function useEditorMode(session: Session | undefined): EditorMode {
  useDevMode((state) => state.active);
  useModeStore((state) => state.prototype);
  useDocumentVersion(session);
  useSelection(session);
  return currentMode(session);
}

/** Cambia de modo. Entrar o salir de la Pizarra marca la página (es un cambio del documento). */
export function setEditorMode(session: Session | undefined, mode: EditorMode): void {
  setDevMode(mode === 'dev');
  useModeStore.setState({ prototype: mode === 'prototype' });
  if (!session || session.readOnly || session.gestureActive) return;
  const whiteboard = isWhiteboardPage(session);
  if (whiteboard === (mode === 'whiteboard')) return;
  session.execute(updateNodes, {
    ids: [session.currentPage],
    props: { mode: mode === 'whiteboard' ? 'whiteboard' : undefined },
  });
}
