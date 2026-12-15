import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  deleteNodes,
  ModelError,
  moveNodes,
  type NodeId,
  type Session,
  updateNodes,
} from '@oblicua-canvas/core';
import type { PageNode } from '@oblicua-canvas/format';
import { Check, FileText, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Button,
  type Key,
  ListBox,
  ListBoxItem,
  Menu,
  MenuItem,
  Popover,
  Separator,
  useDragAndDrop,
} from 'react-aria-components';
import { useDocumentVersion, useSelection } from '../document';
import { createSpacePage, isWhiteboardPage, spacePages } from '../modes';
import { usePanelStore } from './panel-store';
import { RenameInput } from './RenameInput';

export type PageStatus = NonNullable<PageNode['status']>;

/** Estados de página (formato 1.11), como en Figma. */
export const STATUSES: readonly { id: PageStatus; label: MessageDescriptor }[] = [
  { id: 'in-progress', label: msg`En curso` },
  { id: 'review', label: msg`Para revisar` },
  { id: 'done', label: msg`Completa` },
  { id: 'archived', label: msg`Archivada` },
];

/** Una página llamada solo con guiones ("---") se muestra como separador, como en Figma. */
export function isDivider(name: string): boolean {
  return /^\s*-{3,}\s*$/.test(name);
}

/**
 * Páginas del documento: elegir (cambia la página del lienzo), crear, renombrar (doble clic
 * o F2), eliminar (nunca la última), reordenar arrastrando, marcar su estado y usarlas como
 * separadores.
 */
export function PagesList({ session }: { session: Session }) {
  const { t } = useLingui();
  useDocumentVersion(session);
  useSelection(session);
  const doc = session.doc;
  // Solo las páginas del espacio de ahora: las de la Pizarra o las de diseño (ADR 0074).
  const board = isWhiteboardPage(session);
  const pages = spacePages(session, board).map((id) => ({ id }));
  const current = session.currentPage;

  const run = (action: () => void) => {
    if (session.gestureActive) return;
    try {
      action();
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
    }
  };

  const { dragAndDropHooks } = useDragAndDrop<{ id: NodeId }>({
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': String(key) })),
    getAllowedDropOperations: () => ['move'],
    onReorder: (event) => {
      const ids = [...event.keys].map(String);
      const remaining = doc.pages().filter((id) => !ids.includes(id));
      const at = remaining.indexOf(String(event.target.key));
      const index = event.target.dropPosition === 'before' ? at : at + 1;
      run(() =>
        session.execute(moveNodes, {
          ids,
          parent: doc.rootId,
          ...(index < remaining.length ? { index } : {}),
        }),
      );
    },
  });

  const onSelectionChange = (keys: 'all' | Set<Key>) => {
    if (keys === 'all') return;
    const [first] = keys;
    if (first !== undefined) session.setCurrentPage(String(first));
  };

  return (
    <section className="pages" aria-labelledby="pages-title">
      <header className="pages__header">
        <h3 id="pages-title" className="pages__title">{t`Páginas`}</h3>
        <Button
          className="icon-button"
          aria-label={t`Agregar página`}
          onPress={() =>
            run(() =>
              session.execute(createSpacePage, {
                name: board ? t`Pizarra ${pages.length + 1}` : t`Página ${pages.length + 1}`,
                whiteboard: board,
              }),
            )
          }
        >
          <Plus aria-hidden="true" />
        </Button>
      </header>
      <ListBox
        aria-labelledby="pages-title"
        className="pages__list"
        items={pages}
        selectionMode="single"
        selectionBehavior="replace"
        disallowEmptySelection
        selectedKeys={new Set([current])}
        onSelectionChange={onSelectionChange}
        dragAndDropHooks={dragAndDropHooks}
      >
        {(item) => (
          <ListBoxItem id={item.id} textValue={pageName(session, item.id)} className="pages__item">
            <PageRow
              session={session}
              id={item.id}
              run={run}
              onDelete={() => run(() => session.execute(deleteNodes, { ids: [item.id] }))}
            />
          </ListBoxItem>
        )}
      </ListBox>
    </section>
  );
}

interface PageRowProps {
  session: Session;
  id: NodeId;
  run: (action: () => void) => void;
  onDelete: () => void;
}

function PageRow({ session, id, run, onDelete }: PageRowProps) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const renaming = usePanelStore((state) => state.renaming === id);
  const setRenaming = usePanelStore((state) => state.setRenaming);
  const name = pageName(session, id);
  const page = session.doc.get(id);
  const status = page?.type === 'page' ? page.status : undefined;
  const statusLabel = STATUSES.find((entry) => entry.id === status)?.label;
  const [menuOpen, setMenuOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const setStatus = (next: PageStatus | undefined) =>
    run(() => session.execute(updateNodes, { ids: [id], props: { status: next } }));

  if (isDivider(name) && !renaming) {
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: el doble clic es un atajo; con teclado se renombra con F2.
      <div className="pages__row pages__row--divider" onDoubleClick={() => setRenaming(id)}>
        <span className="pages__divider" aria-hidden="true" />
        <span className="visually-hidden">{t`Separador`}</span>
        {session.doc.pages().length > 1 ? (
          <Button
            className="icon-button pages__delete"
            aria-label={t`Eliminar el separador`}
            onPress={onDelete}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    // Clic derecho: estado, renombrar, separador y eliminar (también en las acciones rápidas).
    // biome-ignore lint/a11y/noStaticElementInteractions: el clic derecho es un atajo; con teclado están en las acciones rápidas y F2.
    <div
      ref={rowRef}
      className="pages__row"
      data-status={status}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
    >
      <FileText aria-hidden="true" className="pages__icon" />
      {renaming ? (
        <RenameInput
          label={t`Nombre de la página`}
          value={name}
          onCommit={(value) => {
            setRenaming(undefined);
            if (value && value !== name) {
              run(() => session.execute(updateNodes, { ids: [id], props: { name: value } }));
            }
          }}
          onCancel={() => setRenaming(undefined)}
        />
      ) : (
        // biome-ignore lint/a11y/noStaticElementInteractions: el doble clic es un atajo; con teclado se renombra con F2.
        <span className="pages__name" onDoubleClick={() => setRenaming(id)}>
          {name}
        </span>
      )}
      {statusLabel ? (
        <span className="pages__status" data-status={status}>
          {i18n._(statusLabel)}
        </span>
      ) : null}
      <Popover
        className="file-menu__popover"
        placement="bottom start"
        triggerRef={rowRef}
        isOpen={menuOpen}
        onOpenChange={setMenuOpen}
      >
        <Menu
          className="file-menu"
          aria-label={t`Opciones de la página ${name}`}
          onAction={(key) => {
            setMenuOpen(false);
            const action = String(key);
            if (action === 'rename') setRenaming(id);
            else if (action === 'divider') {
              run(() => session.execute(updateNodes, { ids: [id], props: { name: '---' } }));
            } else if (action === 'delete') onDelete();
            else if (action === 'none') setStatus(undefined);
            else setStatus(action as PageStatus);
          }}
        >
          {STATUSES.map((entry) => (
            <MenuItem key={entry.id} id={entry.id} className="file-menu__item">
              <span className="pages__status-option">
                <span className="pages__dot" data-status={entry.id} aria-hidden="true" />
                {i18n._(entry.label)}
              </span>
              {status === entry.id ? <Check size={14} aria-label={t`Elegido`} /> : null}
            </MenuItem>
          ))}
          {status ? (
            <MenuItem id="none" className="file-menu__item">
              {t`Sin estado`}
            </MenuItem>
          ) : null}
          <Separator className="file-menu__separator" />
          <MenuItem id="rename" className="file-menu__item">
            {t`Renombrar`}
          </MenuItem>
          <MenuItem id="divider" className="file-menu__item">
            {t`Convertir en separador`}
          </MenuItem>
          {session.doc.pages().length > 1 ? (
            <MenuItem id="delete" className="file-menu__item">
              {t`Eliminar`}
            </MenuItem>
          ) : null}
        </Menu>
      </Popover>
      {session.doc.pages().length > 1 ? (
        <Button
          className="icon-button pages__delete"
          aria-label={t`Eliminar ${name}`}
          onPress={onDelete}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}

function pageName(session: Session, id: NodeId): string {
  return session.doc.get(id)?.name || id;
}
