import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import type { CommentStore } from '@oblicua-canvas/sync';
import { EmptyState } from '@oblicua-canvas/ui';
import { MessageCircle } from 'lucide-react';
import { Checkbox } from 'react-aria-components';
import { useDocumentVersion } from '../document';
import { goToThread, initialOf, relativeTime, useCommentsUi, useThreads } from './comments-ui';

/**
 * Lista de comentarios del documento, en el panel derecho mientras se usa la herramienta
 * Comentar (como en Figma): los de la página actual primero, y un clic va al hilo.
 */
export function CommentsPanel({ session, comments }: { session: Session; comments: CommentStore }) {
  const { t, i18n } = useLingui();
  const threads = useThreads(comments);
  const showResolved = useCommentsUi((state) => state.showResolved);
  const setShowResolved = useCommentsUi((state) => state.setShowResolved);
  const open = useCommentsUi((state) => state.open);
  useDocumentVersion(session);

  const page = session.currentPage;
  const listed = threads
    .filter((thread) => showResolved || !thread.resolved)
    .sort((a, b) => Number(b.page === page) - Number(a.page === page));
  const pageName = (id: string) => (session.doc.has(id) ? session.doc.require(id).name : '');

  return (
    <div className="comments-panel">
      <Checkbox
        className="comments-panel__toggle"
        isSelected={showResolved}
        onChange={setShowResolved}
      >
        <span className="comments-panel__box" aria-hidden="true" />
        {t`Mostrar resueltos`}
      </Checkbox>
      {listed.length === 0 ? (
        <EmptyState
          icon={<MessageCircle />}
          title={t`No hay comentarios`}
          description={
            comments.readOnly
              ? t`Cuando alguien comente, lo verás aquí.`
              : t`Haz clic en el lienzo para dejar un comentario.`
          }
        />
      ) : (
        <ul className="comments-panel__list" aria-label={t`Comentarios`}>
          {listed.map((thread) => {
            const first = thread.messages[0];
            const replies = thread.messages.length - 1;
            return (
              <li key={thread.id}>
                <button
                  type="button"
                  className="comments-panel__item"
                  data-open={thread.id === open ? '' : undefined}
                  data-resolved={thread.resolved ? '' : undefined}
                  onClick={() => goToThread(session, thread)}
                >
                  <span className="comment-message__meta">
                    <span className="comment-message__avatar" aria-hidden="true">
                      {initialOf(first?.author ?? '')}
                    </span>
                    <span className="comment-message__author">{first?.author}</span>
                    <time className="comment-message__time" dateTime={first?.createdAt}>
                      {first ? relativeTime(first.createdAt, i18n.locale) : ''}
                    </time>
                  </span>
                  <span className="comments-panel__body">{first?.body}</span>
                  <span className="comments-panel__extra">
                    {thread.page !== page ? <span>{pageName(thread.page)}</span> : null}
                    {replies > 0 ? (
                      <span>{replies === 1 ? t`1 respuesta` : t`${replies} respuestas`}</span>
                    ) : null}
                    {thread.resolved ? <span>{t`Resuelto`}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
