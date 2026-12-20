import { useLingui } from '@lingui/react/macro';
import { AtSign, Bell, CornerDownRight, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, DialogTrigger, Heading, Popover } from 'react-aria-components';
import { initialOf, relativeTime } from '../comments/comments-ui';
import { useAccount } from './auth';
import { markNoticesRead, type Notice, openNotice, useNotices } from './notices';

const KIND_ICON = { mencion: AtSign, respuesta: CornerDownRight, comentario: MessageCircle };

/**
 * La campanita (ADR 0086), en el Inicio y en el editor: menciones, respuestas y comentarios
 * nuevos en los archivos de la cuenta. Un clic lleva al hilo. Sin cuenta no se muestra.
 */
export function NoticesBell({ className }: { className?: string }) {
  const { t, i18n } = useLingui();
  const signedIn = useAccount((state) => state.status === 'signed-in');
  const notices = useNotices((state) => state.notices);
  const unread = useNotices((state) => state.unread);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  if (!signedIn) return null;

  const title = (notice: Notice) => {
    const { from, fileName: file } = notice;
    if (notice.kind === 'mencion') return t`${from} te mencionó en ${file}`;
    if (notice.kind === 'respuesta') return t`${from} respondió en ${file}`;
    return t`${from} comentó en ${file}`;
  };

  const go = async (notice: Notice) => {
    setError(undefined);
    try {
      await openNotice(notice);
      setOpen(false);
    } catch {
      setError(t`No se pudo abrir ese archivo. Quizás ya no está en tu cuenta.`);
    }
  };

  return (
    <DialogTrigger
      isOpen={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(undefined);
      }}
    >
      <Button
        className={['notices-bell', className].filter(Boolean).join(' ')}
        aria-label={unread > 0 ? t`Avisos, ${unread} sin leer` : t`Avisos`}
      >
        <Bell aria-hidden="true" />
        {unread > 0 ? (
          <span className="notices-bell__badge" aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </Button>
      <Popover className="notices__popover" placement="bottom end" offset={8}>
        <Dialog className="notices" aria-label={t`Avisos`}>
          <div className="notices__head">
            <Heading slot="title" className="notices__title">
              {t`Avisos`}
            </Heading>
            {unread > 0 ? (
              <Button className="notices__all" onPress={() => void markNoticesRead()}>
                {t`Marcar todo como leído`}
              </Button>
            ) : null}
          </div>
          {error ? (
            <p className="notices__error" role="alert">
              {error}
            </p>
          ) : null}
          {notices.length === 0 ? (
            <div className="notices__empty">
              <Bell aria-hidden="true" />
              <p>{t`No tienes avisos`}</p>
              <p className="notices__hint">
                {t`Aquí verás cuando te mencionen o respondan en los archivos de tu cuenta.`}
              </p>
            </div>
          ) : (
            <ul className="notices__list" aria-label={t`Avisos`}>
              {notices.map((notice) => {
                const Icon = KIND_ICON[notice.kind];
                return (
                  <li key={notice.id}>
                    <Button
                      className="notices__item"
                      data-unread={notice.read ? undefined : ''}
                      onPress={() => void go(notice)}
                    >
                      <span className="notices__avatar" aria-hidden="true">
                        {initialOf(notice.from)}
                        <Icon />
                      </span>
                      <span className="notices__text">
                        <span className="notices__line">{title(notice)}</span>
                        <span className="notices__excerpt">{notice.excerpt}</span>
                        <time
                          className="notices__time"
                          dateTime={new Date(notice.createdAt).toISOString()}
                        >
                          {relativeTime(new Date(notice.createdAt).toISOString(), i18n.locale)}
                        </time>
                      </span>
                      {notice.read ? null : (
                        <span className="notices__dot">
                          <span className="visually-hidden">{t`Sin leer`}</span>
                        </span>
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
