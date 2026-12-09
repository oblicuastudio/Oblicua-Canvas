import { useLingui } from '@lingui/react/macro';
import type { Session, Vec2 } from '@oblicua-canvas/core';
import type { CommentThread } from '@oblicua-canvas/format';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import type { CommentStore } from '@oblicua-canvas/sync';
import { Button } from '@oblicua-canvas/ui';
import { Check, Trash2, X } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useViewStore } from '../canvas/view-store';
import { localName } from '../collab/presence';
import { useSelection } from '../document';
import { useToolStore } from '../tools';
import {
  anchorAt,
  initialOf,
  relativeTime,
  threadPoint,
  useCommentsUi,
  useThreads,
} from './comments-ui';

/** Ancho del hilo abierto, para ponerlo del lado del marcador donde entra. */
const POPOVER_WIDTH = 300;

interface CommentLayerProps {
  session: Session;
  comments: CommentStore;
}

/**
 * Comentarios sobre el lienzo, con la herramienta Comentar (H21): los marcadores de los hilos de
 * la página, el hilo abierto y el comentario nuevo. Un clic en el lienzo abre uno nuevo; la
 * rueda y el botón del medio siguen moviendo la vista.
 */
export function CommentLayer({ session, comments }: CommentLayerProps) {
  const { t } = useLingui();
  const threads = useThreads(comments);
  const camera = useViewStore((state) => state.camera);
  const viewport = useViewStore((state) => state.viewport);
  const open = useCommentsUi((state) => state.open);
  const draft = useCommentsUi((state) => state.draft);
  const showResolved = useCommentsUi((state) => state.showResolved);
  const setOpen = useCommentsUi((state) => state.setOpen);
  const setDraft = useCommentsUi((state) => state.setDraft);
  useSelection(session);
  const page = session.currentPage;

  // Esc cierra el hilo o el comentario nuevo; sin nada abierto, sale de la herramienta.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Un diálogo o un menú abiertos se cierran primero (con su propio Esc).
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      const ui = useCommentsUi.getState();
      event.preventDefault();
      event.stopPropagation();
      if (ui.open || ui.draft) {
        ui.setOpen(undefined);
        ui.setDraft(undefined);
      } else {
        useToolStore.getState().setActive('move');
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);

  // Al salir de la herramienta se cierra lo abierto.
  useEffect(
    () => () => {
      useCommentsUi.getState().setOpen(undefined);
      useCommentsUi.getState().setDraft(undefined);
    },
    [],
  );

  const visible = threads.filter(
    (thread) => thread.page === page && (showResolved || !thread.resolved || thread.id === open),
  );
  const toScreen = (point: Vec2) => pageToScreen(camera, point);
  const [dragging, setDragging] = useState<{ id: string; point: Vec2 }>();
  const justDragged = useRef(false);

  /**
   * Arrastrar un marcador lo mueve (como en Figma): pasados 3 px deja de ser un clic. Al
   * soltarlo, el hilo queda pegado a la capa de arriba en ese punto, o suelto en la página.
   */
  const startPinDrag = (event: React.PointerEvent<HTMLButtonElement>, thread: CommentThread) => {
    event.stopPropagation();
    if (event.button !== 0 || comments.readOnly) return;
    const controller = useViewStore.getState().controller;
    if (!controller) return;
    const target = event.currentTarget;
    const originX = event.clientX;
    const originY = event.clientY;
    let moved = false;
    target.setPointerCapture(event.pointerId);
    const move = (next: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(next.clientX - originX, next.clientY - originY) < 3) return;
      moved = true;
      setDragging({ id: thread.id, point: controller.toPage(next.clientX, next.clientY) });
    };
    const end = (last: globalThis.PointerEvent) => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      setDragging(undefined);
      if (!moved || last.type === 'pointercancel') return;
      justDragged.current = true;
      const point = controller.toPage(last.clientX, last.clientY);
      comments.move(thread.id, point, anchorAt(session, thread.page, point));
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };
  const opened = visible.find((thread) => thread.id === open);

  const startDraft = (event: React.PointerEvent<HTMLDivElement>) => {
    // Solo el botón principal: el del medio sigue moviendo la vista.
    if (event.button !== 0) return;
    // Sin esto, después del clic el navegador pasa el foco al lienzo y el campo nuevo lo pierde.
    event.preventDefault();
    if (open || draft) {
      setOpen(undefined);
      setDraft(undefined);
      return;
    }
    if (comments.readOnly) return;
    const controller = useViewStore.getState().controller;
    if (!controller) return;
    const position = controller.toPage(event.clientX, event.clientY);
    const anchor = anchorAt(session, page, position);
    setDraft({ page, position, ...(anchor ? { anchor } : {}) });
  };

  return (
    <div className="comments" data-testid="comentarios" data-canvas-ui="">
      <div className="comments__surface" onPointerDown={startDraft} />
      {visible.map((thread) => {
        const at = toScreen(
          dragging?.id === thread.id ? dragging.point : threadPoint(session, thread),
        );
        const first = thread.messages[0];
        return (
          <button
            key={thread.id}
            type="button"
            className="comment-pin"
            data-resolved={thread.resolved ? '' : undefined}
            data-open={thread.id === open ? '' : undefined}
            data-dragging={dragging?.id === thread.id ? '' : undefined}
            style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
            aria-label={t`Comentario de ${first?.author ?? ''}: ${first?.body ?? ''}`}
            onPointerDown={(event) => startPinDrag(event, thread)}
            onClick={() => {
              if (justDragged.current) {
                justDragged.current = false;
                return;
              }
              setOpen(thread.id === open ? undefined : thread.id);
            }}
          >
            <span aria-hidden="true">{initialOf(first?.author ?? '')}</span>
          </button>
        );
      })}
      {draft && draft.page === page ? (
        <Popover at={toScreen(draft.position)} width={viewport.width}>
          <Composer
            label={t`Agregar un comentario`}
            submit={t`Publicar`}
            autoFocus
            onSubmit={(body) => {
              const id = comments.create({
                page: draft.page,
                position: draft.position,
                ...(draft.anchor ? { anchor: draft.anchor } : {}),
                author: localName(),
                body,
              });
              setOpen(id);
            }}
            onCancel={() => setDraft(undefined)}
          />
        </Popover>
      ) : null}
      {opened ? (
        <Popover
          at={toScreen(dragging?.id === opened.id ? dragging.point : threadPoint(session, opened))}
          width={viewport.width}
        >
          <ThreadView thread={opened} comments={comments} />
        </Popover>
      ) : null}
    </div>
  );
}

function Popover({ at, width, children }: { at: Vec2; width: number; children: React.ReactNode }) {
  const left = at.x + 24 + POPOVER_WIDTH > width ? at.x - 24 - POPOVER_WIDTH : at.x + 24;
  return (
    <div
      className="comment-popover"
      style={{ transform: `translate(${Math.max(8, left)}px, ${Math.max(8, at.y - 16)}px)` }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}

function ThreadView({ thread, comments }: { thread: CommentThread; comments: CommentStore }) {
  const { t, i18n } = useLingui();
  const setOpen = useCommentsUi((state) => state.setOpen);
  const me = localName();
  const first = thread.messages[0];
  const writable = !comments.readOnly;
  return (
    <section className="comment-thread" aria-label={t`Hilo de comentarios`}>
      <header className="comment-thread__header">
        {writable ? (
          <Button
            variant="ghost"
            aria-label={thread.resolved ? t`Volver a abrir` : t`Resolver`}
            aria-pressed={thread.resolved === true}
            onPress={() => comments.setResolved(thread.id, !thread.resolved)}
          >
            <Check size={16} aria-hidden="true" />
          </Button>
        ) : null}
        {writable && first?.author === me ? (
          <Button
            variant="ghost"
            aria-label={t`Eliminar el hilo`}
            onPress={() => {
              comments.deleteThread(thread.id);
              setOpen(undefined);
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
          </Button>
        ) : null}
        <Button variant="ghost" aria-label={t`Cerrar`} onPress={() => setOpen(undefined)}>
          <X size={16} aria-hidden="true" />
        </Button>
      </header>
      {thread.resolved ? <p className="comment-thread__resolved">{t`Resuelto`}</p> : null}
      <ol className="comment-thread__messages">
        {thread.messages.map((message, index) => (
          <li key={message.id} className="comment-message">
            <div className="comment-message__meta">
              <span className="comment-message__avatar" aria-hidden="true">
                {initialOf(message.author)}
              </span>
              <span className="comment-message__author">{message.author}</span>
              <time className="comment-message__time" dateTime={message.createdAt}>
                {relativeTime(message.createdAt, i18n.locale)}
              </time>
              {writable && index > 0 && message.author === me ? (
                <Button
                  variant="ghost"
                  className="comment-message__delete"
                  aria-label={t`Eliminar el mensaje`}
                  onPress={() => comments.deleteMessage(thread.id, message.id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            <p className="comment-message__body">{message.body}</p>
          </li>
        ))}
      </ol>
      {writable ? (
        <Composer
          label={t`Responder`}
          submit={t`Responder`}
          onSubmit={(body) => comments.reply(thread.id, me, body)}
        />
      ) : (
        <p className="comment-thread__readonly">{t`Con permiso para ver no se puede comentar.`}</p>
      )}
    </section>
  );
}

interface ComposerProps {
  label: string;
  submit: string;
  autoFocus?: boolean;
  onSubmit: (body: string) => void;
  onCancel?: () => void;
}

/** Campo para escribir: Enter publica, Mayús+Enter salta de línea (como en Figma). */
function Composer({ label, submit, autoFocus, onSubmit, onCancel }: ComposerProps) {
  const [body, setBody] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!body.trim()) return;
    onSubmit(body);
    setBody('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    } else if (event.key === 'Escape' && onCancel) {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };
  return (
    <form className="comment-composer" onSubmit={send}>
      <textarea
        ref={field}
        className="comment-composer__field"
        aria-label={label}
        placeholder={label}
        rows={2}
        maxLength={10_000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <Button variant="primary" type="submit" isDisabled={!body.trim()}>
        {submit}
      </Button>
    </form>
  );
}
