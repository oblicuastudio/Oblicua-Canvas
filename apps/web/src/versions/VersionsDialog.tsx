import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import type { VersionPoint, VersionStore } from '@oblicua-canvas/sync';
import { Button as UiButton } from '@oblicua-canvas/ui';
import { Clock, History, LoaderCircle, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
} from 'react-aria-components';
import { useDocumentVersion } from '../document';
import { duplicateVersion, useVersionList, useVersionsUi, versionAuthor } from './actions';
import { renderVersionPage } from './preview';
import './versions.css';

const CURRENT = 'actual';

function formatWhen(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(at),
  );
}

/**
 * Historial de versiones (ADR 0059), como el de Figma: la versión actual arriba y los puntos
 * guardados debajo. Elegir uno lo muestra; desde ahí se restaura, se duplica o se le pone nombre.
 */
export function VersionsDialog({
  session,
  store,
}: {
  session: Session | undefined;
  store: VersionStore | undefined;
}) {
  const { t, i18n } = useLingui();
  const open = useVersionsUi((state) => state.open);
  const setOpen = useVersionsUi((state) => state.setOpen);
  const points = useVersionList(store);
  const readOnly = session?.readOnly ?? true;
  const [selected, setSelected] = useState<string>(CURRENT);
  const [page, setPage] = useState<string>();
  const [preview, setPreview] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<VersionPoint | 'new'>();
  const [confirmRestore, setConfirmRestore] = useState(false);
  const docVersion = useDocumentVersion(session);

  useEffect(() => {
    if (open !== 'history') {
      setSelected(CURRENT);
      setEditing(undefined);
      setConfirmRestore(false);
    }
  }, [open]);

  const point = points.find((entry) => entry.id === selected);
  // El archivo de lo elegido: el de ahora o el de ese punto.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `docVersion` rehace la versión actual cuando se edita.
  const file = useMemo<OblicuaFile | undefined>(() => {
    if (open !== 'history' || !session) return undefined;
    try {
      if (selected === CURRENT) return session.toFile();
      return store?.fileAt(selected);
    } catch (error) {
      console.error('Oblicua Canvas: no se pudo leer la versión', error);
      return undefined;
    }
  }, [open, session, store, selected, selected === CURRENT ? docVersion : 0]);

  const pages = useMemo(
    () => (file?.document.children ?? []).map((child) => ({ id: child.id, name: child.name })),
    [file],
  );

  useEffect(() => {
    if (!pages.some((entry) => entry.id === page)) setPage(pages[0]?.id);
  }, [pages, page]);

  useEffect(() => {
    if (!file || !page) {
      setPreview(undefined);
      return;
    }
    let cancelled = false;
    let url: string | undefined;
    setLoading(true);
    void renderVersionPage(file, page)
      .then((next) => {
        url = next;
        if (cancelled) {
          if (next) URL.revokeObjectURL(next);
          return;
        }
        setPreview(next);
      })
      .catch((error: unknown) => {
        console.error('Oblicua Canvas: no se pudo dibujar la versión', error);
        if (!cancelled) setPreview(undefined);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, page]);

  const title = (entry: VersionPoint) =>
    entry.name || (entry.auto ? t`Guardado automático` : t`Versión sin nombre`);

  const restore = () => {
    if (!store || !point) return;
    try {
      store.restore(point.id, {
        name: t`Antes de restaurar «${title(point)}»`,
        author: versionAuthor(),
      });
      setOpen(undefined);
    } catch (error) {
      console.error('Oblicua Canvas: no se pudo restaurar la versión', error);
    }
  };

  return (
    <>
      <ModalOverlay
        isOpen={open === 'history'}
        onOpenChange={(isOpen) => setOpen(isOpen ? 'history' : undefined)}
        isDismissable
        className="shortcuts__overlay"
      >
        <Modal className="versions__modal">
          <Dialog className="versions" aria-label={t`Historial de versiones`}>
            {({ close }) => (
              <>
                <aside className="versions__side">
                  <header className="versions__head">
                    <Heading slot="title" className="shortcuts__title">
                      {t`Historial de versiones`}
                    </Heading>
                    {!readOnly ? (
                      <Button
                        className="icon-button versions__add"
                        aria-label={t`Guardar una versión`}
                        onPress={() => setEditing('new')}
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    ) : null}
                  </header>
                  <ul className="versions__list" aria-label={t`Versiones`}>
                    <li>
                      <Button
                        className="versions__item"
                        data-selected={selected === CURRENT ? '' : undefined}
                        aria-current={selected === CURRENT ? 'true' : false}
                        onPress={() => setSelected(CURRENT)}
                      >
                        <span className="versions__dot versions__dot--current" aria-hidden="true" />
                        <span className="versions__item-text">
                          <span className="versions__name">{t`Versión actual`}</span>
                          <span className="versions__meta">{t`Lo que estás viendo en el lienzo`}</span>
                        </span>
                      </Button>
                    </li>
                    {points.map((entry) => (
                      <li key={entry.id} className="versions__row">
                        <Button
                          className="versions__item"
                          data-selected={selected === entry.id ? '' : undefined}
                          data-auto={entry.auto ? '' : undefined}
                          aria-current={selected === entry.id ? 'true' : false}
                          onPress={() => {
                            setSelected(entry.id);
                            setConfirmRestore(false);
                          }}
                        >
                          <span className="versions__dot" aria-hidden="true" />
                          <span className="versions__item-text">
                            <span className="versions__name">{title(entry)}</span>
                            {entry.description ? (
                              <span className="versions__description">{entry.description}</span>
                            ) : null}
                            <span className="versions__meta">
                              {entry.author
                                ? t`${formatWhen(entry.createdAt, i18n.locale)} · ${entry.author}`
                                : formatWhen(entry.createdAt, i18n.locale)}
                            </span>
                          </span>
                        </Button>
                        {!readOnly ? (
                          <MenuTrigger>
                            <Button
                              className="icon-button versions__more"
                              aria-label={t`Más opciones para ${title(entry)}`}
                            >
                              <span aria-hidden="true">···</span>
                            </Button>
                            <Popover className="file-menu__popover" placement="bottom end">
                              <Menu
                                className="file-menu"
                                onAction={(key) => {
                                  if (key === 'name') setEditing(entry);
                                  else if (key === 'delete') {
                                    store?.remove(entry.id);
                                    if (selected === entry.id) setSelected(CURRENT);
                                  }
                                }}
                              >
                                <MenuItem id="name" className="file-menu__item">
                                  {entry.name ? t`Editar el nombre…` : t`Ponerle nombre…`}
                                </MenuItem>
                                <MenuItem id="delete" className="file-menu__item">
                                  {t`Quitar del historial`}
                                </MenuItem>
                              </Menu>
                            </Popover>
                          </MenuTrigger>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {points.length === 0 ? (
                    <p className="versions__empty">
                      <Clock size={14} aria-hidden="true" />
                      {t`Todavía no hay versiones. Se guarda una automática cada 30 minutos de trabajo, y puedes guardar una con nombre cuando quieras (Ctrl+Alt+S).`}
                    </p>
                  ) : null}
                </aside>

                <section className="versions__main" aria-label={t`Vista previa`}>
                  <header className="versions__toolbar">
                    <fieldset className="versions__pages" aria-label={t`Páginas`}>
                      {pages.map((entry) => (
                        <Button
                          key={entry.id}
                          className="versions__page"
                          data-selected={entry.id === page ? '' : undefined}
                          aria-pressed={entry.id === page}
                          onPress={() => setPage(entry.id)}
                        >
                          {entry.name}
                        </Button>
                      ))}
                    </fieldset>
                    <UiButton variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                      <X aria-hidden="true" />
                    </UiButton>
                  </header>
                  <div className="versions__stage" data-loading={loading ? '' : undefined}>
                    {preview ? (
                      <img src={preview} alt={t`Vista previa de la página`} draggable={false} />
                    ) : loading ? null : (
                      <p className="versions__blank">{t`Esta página está vacía.`}</p>
                    )}
                    {loading ? (
                      <LoaderCircle className="versions__spinner" aria-label={t`Dibujando…`} />
                    ) : null}
                  </div>
                  {point ? (
                    <footer className="versions__actions">
                      {confirmRestore ? (
                        <>
                          <p className="versions__confirm">
                            {t`El diseño vuelve a como estaba en esta versión. Lo de ahora queda guardado en el historial, así que se puede volver.`}
                          </p>
                          <UiButton variant="secondary" onPress={() => setConfirmRestore(false)}>
                            {t`Cancelar`}
                          </UiButton>
                          <UiButton variant="primary" onPress={restore}>
                            {t`Restaurar`}
                          </UiButton>
                        </>
                      ) : (
                        <>
                          <UiButton
                            variant="secondary"
                            isDisabled={!file}
                            onPress={() => {
                              if (!file) return;
                              setOpen(undefined);
                              void duplicateVersion(file, point).catch((error: unknown) =>
                                console.error('Oblicua Canvas: no se pudo duplicar', error),
                              );
                            }}
                          >
                            {t`Duplicar como archivo nuevo`}
                          </UiButton>
                          {!readOnly ? (
                            <UiButton variant="primary" onPress={() => setConfirmRestore(true)}>
                              <History size={15} aria-hidden="true" />
                              {t`Restaurar esta versión`}
                            </UiButton>
                          ) : null}
                        </>
                      )}
                    </footer>
                  ) : null}
                </section>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
      <SaveVersionDialog
        store={store}
        editing={open === 'save' ? 'new' : editing}
        onClose={() => {
          setEditing(undefined);
          if (open === 'save') setOpen(undefined);
        }}
      />
    </>
  );
}

/** Guardar un punto con nombre (Ctrl/⌘+Alt+S), o cambiarle el nombre a uno. */
function SaveVersionDialog({
  store,
  editing,
  onClose,
}: {
  store: VersionStore | undefined;
  editing: VersionPoint | 'new' | undefined;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  useEffect(() => {
    if (editing === undefined) return;
    setName(editing === 'new' ? '' : editing.name);
    setDescription(editing === 'new' ? '' : (editing.description ?? ''));
  }, [editing]);
  const isNew = editing === 'new';
  return (
    <ModalOverlay
      isOpen={editing !== undefined}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      isDismissable
      className="shortcuts__overlay"
    >
      <Modal className="share__modal">
        <Dialog className="share">
          <form
            className="versions__form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!store || !name.trim()) return;
              try {
                if (editing === 'new') {
                  store.save({ name, description, author: versionAuthor() });
                } else if (editing) {
                  store.rename(editing.id, name, description);
                }
                onClose();
              } catch (error) {
                console.error('Oblicua Canvas: no se pudo guardar la versión', error);
              }
            }}
          >
            <Heading slot="title" className="shortcuts__title">
              {isNew ? t`Guardar en el historial de versiones` : t`Nombre de la versión`}
            </Heading>
            {isNew ? (
              <p className="share__text">
                {t`Un punto con nombre al que puedes volver cuando quieras. Lo ve toda la gente del archivo.`}
              </p>
            ) : null}
            <label className="share__link-label" htmlFor="version-name">
              {t`Nombre`}
            </label>
            <input
              id="version-name"
              className="share__link-input"
              type="text"
              value={name}
              maxLength={120}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
            <label className="share__link-label" htmlFor="version-description">
              {t`Descripción (opcional)`}
            </label>
            <textarea
              id="version-description"
              className="share__link-input versions__textarea"
              value={description}
              maxLength={500}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
            <div className="versions__form-actions">
              <UiButton variant="secondary" onPress={onClose}>
                {t`Cancelar`}
              </UiButton>
              <UiButton variant="primary" type="submit" isDisabled={!name.trim()}>
                {t`Guardar`}
              </UiButton>
            </div>
          </form>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
