import { useLingui } from '@lingui/react/macro';
import {
  createPage,
  deleteNodes,
  ModelError,
  moveNodes,
  type NodeId,
  type Session,
  updateNodes,
} from '@oblicua-canvas/core';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { Button, type Key, ListBox, ListBoxItem, useDragAndDrop } from 'react-aria-components';
import { useDocumentVersion, useSelection } from '../document';
import { usePanelStore } from './panel-store';
import { RenameInput } from './RenameInput';

/**
 * Páginas del documento: elegir (cambia la página del lienzo), crear, renombrar (doble clic
 * o F2), eliminar (nunca la última) y reordenar arrastrando.
 */
export function PagesList({ session }: { session: Session }) {
  const { t } = useLingui();
  useDocumentVersion(session);
  useSelection(session);
  const doc = session.doc;
  const pages = doc.pages().map((id) => ({ id }));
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
            run(() => session.execute(createPage, { name: t`Página ${doc.pages().length + 1}` }))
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
  const renaming = usePanelStore((state) => state.renaming === id);
  const setRenaming = usePanelStore((state) => state.setRenaming);
  const name = pageName(session, id);
  return (
    <div className="pages__row">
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
