import { createPage, defineCommand, type NodeId, type Session } from '@oblicua-canvas/core';
import { create } from 'zustand';
import { setDevMode, useDevMode } from './devmode/devmode';
import { useDocumentValue, useSelection } from './document';
import type { ToolId } from './tools';

/**
 * Modos del editor (ADR 0062), en la barra flotante de arriba: Diseño, Prototipo, Desarrollo y
 * Pizarra. Diseño y Prototipo son de la interfaz; Desarrollo es el modo desarrollador (H22).
 * La Pizarra es **un espacio aparte del mismo archivo** (ADR 0074): sus páginas son las que
 * tienen `page.mode = "whiteboard"` (formato 1.12). Elegirla lleva a esas páginas (o crea la
 * primera, en blanco); Diseño, Prototipo y Desarrollo vuelven a las páginas de diseño.
 */
export type EditorMode = 'design' | 'prototype' | 'dev' | 'whiteboard';

interface ModeState {
  /** Con el modo Prototipo, el panel de la derecha muestra las interacciones. */
  prototype: boolean;
  /** La última página de cada espacio, para volver a donde se estaba. */
  lastDesign: NodeId | undefined;
  lastBoard: NodeId | undefined;
}

export const useModeStore = create<ModeState>(() => ({
  prototype: false,
  lastDesign: undefined,
  lastBoard: undefined,
}));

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
  // Cambiar de página también avisa por la selección.
  useSelection(session);
  useDocumentValue(session, () => isWhiteboardPage(session));
  return currentMode(session);
}

/** Las páginas de un espacio: las de la Pizarra o las de diseño, en su orden. */
export function spacePages(session: Session, whiteboard: boolean): NodeId[] {
  return session.doc.pages().filter((id) => isWhiteboardPage(session, id) === whiteboard);
}

/** Crea una página de un espacio (de Pizarra o de diseño), en un solo paso. */
export const createSpacePage = defineCommand<{ name: string; whiteboard: boolean }, NodeId>({
  id: 'pages.createSpace',
  run(ctx, args) {
    const id = createPage.run(ctx, { name: args.name });
    if (args.whiteboard) ctx.tx.set(id, 'mode', 'whiteboard');
    return id;
  },
});

/** Nombres de las páginas que se crean al entrar a un espacio vacío ("Pizarra 1", "Página 1"). */
export interface SpaceNames {
  board: (number: number) => string;
  design: (number: number) => string;
}

/**
 * Cambia de modo. Entrar a la Pizarra lleva a sus páginas (la última visitada, o la primera; si
 * no hay, crea una en blanco); salir vuelve a la última página de diseño. Así se cambia de
 * espacio sin tocar lo que hay en las páginas.
 */
export function setEditorMode(
  session: Session | undefined,
  mode: EditorMode,
  names?: SpaceNames,
): void {
  setDevMode(mode === 'dev');
  useModeStore.setState({ prototype: mode === 'prototype' });
  if (!session || session.gestureActive) return;
  const toBoard = mode === 'whiteboard';
  if (isWhiteboardPage(session) === toBoard) return;

  const state = useModeStore.getState();
  // Se recuerda dónde se estaba en el espacio que se deja.
  useModeStore.setState(
    toBoard ? { lastDesign: session.currentPage } : { lastBoard: session.currentPage },
  );
  const pages = spacePages(session, toBoard);
  const remembered = toBoard ? state.lastBoard : state.lastDesign;
  const target = remembered !== undefined && pages.includes(remembered) ? remembered : pages[0];
  if (target !== undefined) {
    session.setCurrentPage(target);
    return;
  }
  // El espacio está vacío: se crea su primera página (si el enlace permite editar).
  if (session.readOnly || !names) return;
  session.execute(createSpacePage, {
    name: toBoard ? names.board(1) : names.design(1),
    whiteboard: toBoard,
  });
}
