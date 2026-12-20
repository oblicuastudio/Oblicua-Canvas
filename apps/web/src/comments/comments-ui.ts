import {
  applyToPoint,
  invert,
  type NodeId,
  rectContainsPoint,
  type Session,
  type Vec2,
} from '@oblicua-canvas/core';
import type { CommentThread } from '@oblicua-canvas/format';
import type { CommentStore } from '@oblicua-canvas/sync';
import { useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { useViewStore } from '../canvas/view-store';
import { useToolStore } from '../tools';

/**
 * Comentarios en el editor (H21, ADR 0038), como en Figma: la herramienta Comentar (C) muestra
 * los marcadores de los hilos sobre el lienzo y la lista en el panel derecho; un clic en el
 * lienzo abre un comentario nuevo, anclado a la capa de arriba de todo en ese punto.
 */

export interface CommentDraft {
  page: NodeId;
  position: Vec2;
  anchor?: { node: NodeId; offset: Vec2 };
}

interface CommentsUiState {
  /** Hilo abierto en el lienzo. */
  open: string | undefined;
  /** Comentario nuevo que se está escribiendo. */
  draft: CommentDraft | undefined;
  showResolved: boolean;
  /** Hilo al que hay que ir apenas el documento esté listo (desde un aviso, ADR 0086). */
  pending: string | undefined;
  focusThread: (id: string | undefined) => void;
  setOpen: (id: string | undefined) => void;
  setDraft: (draft: CommentDraft | undefined) => void;
  setShowResolved: (show: boolean) => void;
}

export const useCommentsUi = create<CommentsUiState>((set) => ({
  open: undefined,
  draft: undefined,
  showResolved: false,
  pending: undefined,
  focusThread: (pending) => set({ pending }),
  setOpen: (open) => set({ open, draft: undefined }),
  setDraft: (draft) => set({ draft, open: undefined }),
  setShowResolved: (showResolved) => set({ showResolved }),
}));

const EMPTY: readonly CommentThread[] = [];
const noop = () => () => {};

/** Hilos del documento; se vuelve a pintar con cada cambio, propio o ajeno. */
export function useThreads(store: CommentStore | undefined): readonly CommentThread[] {
  return useSyncExternalStore(
    store ? (notify) => store.subscribe(notify) : noop,
    () => store?.threads() ?? EMPTY,
  );
}

/**
 * Dónde está el hilo en su página: sobre su nodo si sigue existiendo (se mueve con él), o en el
 * lugar donde se creó.
 */
export function threadPoint(session: Session, thread: CommentThread): Vec2 {
  if (thread.node && thread.offset && session.doc.has(thread.node)) {
    return applyToPoint(session.doc.worldTransform(thread.node), thread.offset);
  }
  return thread.position;
}

/** La capa de arriba de todo de la página en ese punto, para anclar un comentario nuevo. */
export function anchorAt(
  session: Session,
  page: NodeId,
  point: Vec2,
): CommentDraft['anchor'] | undefined {
  const doc = session.doc;
  const children = doc.childrenOf(page);
  for (let i = children.length - 1; i >= 0; i--) {
    const id = children[i] as NodeId;
    const node = doc.require(id) as { visible?: boolean };
    if (node.visible === false) continue;
    const box = doc.worldBounds(id);
    if (!box || !rectContainsPoint(box, point)) continue;
    const inverse = invert(doc.worldTransform(id));
    if (!inverse) continue;
    return { node: id, offset: applyToPoint(inverse, point) };
  }
  return undefined;
}

/** Va a un hilo: su página, centrado en la vista y abierto. */
export function goToThread(session: Session, thread: CommentThread): void {
  if (session.currentPage !== thread.page && session.doc.pages().includes(thread.page)) {
    session.setCurrentPage(thread.page);
  }
  useViewStore.getState().controller?.centerOnPoint(threadPoint(session, thread));
  useCommentsUi.getState().setOpen(thread.id);
}

/**
 * Va al hilo pendiente (el de un aviso) cuando el documento, sus comentarios y el lienzo están
 * listos: con la herramienta Comentar, como en Figma. Si el hilo se borró, no hace nada.
 */
export function usePendingThread(
  session: Session | undefined,
  store: CommentStore | undefined,
  ready: boolean,
): void {
  const pending = useCommentsUi((state) => state.pending);
  const threads = useThreads(store);
  useEffect(() => {
    if (!pending || !session || !ready) return;
    const thread = threads.find((item) => item.id === pending);
    if (!thread) return;
    useCommentsUi.getState().focusThread(undefined);
    if (thread.resolved) useCommentsUi.getState().setShowResolved(true);
    useToolStore.getState().setActive('comment');
    goToThread(session, thread);
  }, [pending, session, ready, threads]);
}

/** "hace 5 minutos", "ayer"… en el idioma de la interfaz. */
export function relativeTime(iso: string, locale: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(0, 'second');
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs < 30 * 86_400) return format.format(Math.round(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso));
}

export const initialOf = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';
