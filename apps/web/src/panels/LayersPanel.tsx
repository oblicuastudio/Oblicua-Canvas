import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  ModelError,
  moveNodes,
  type NodeId,
  type Session,
  updateNodes,
} from '@oblicua-canvas/core';
import { EmptyState } from '@oblicua-canvas/ui';
import { ChevronRight, Eye, EyeOff, Layers, Lock, LockOpen, VenetianMask } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Collection,
  type Key,
  ListLayout,
  Tree,
  TreeItem,
  TreeItemContent,
  useDragAndDrop,
  Virtualizer,
} from 'react-aria-components';
import { useContextMenu } from '../context-menu/store';
import { useDocumentVersion, useSelection } from '../document';
import { NODE_KINDS } from '../nodes';
import { ancestorsToExpand, dropMove, type LayerItem, layerItems } from './layer-tree';
import { usePanelStore } from './panel-store';
import { RenameInput } from './RenameInput';

const LAYER_TYPE = 'application/x-oblicua-canvas-layer';

/**
 * Panel de capas: árbol accesible (teclado y lector de pantalla con React Aria),
 * virtualizado para documentos grandes. La selección es la misma que la del lienzo.
 * Se reordena arrastrando, o con Ctrl/⌘+[ y ] desde el teclado.
 */
export function LayersPanel({ session }: { session: Session }) {
  const { t } = useLingui();
  const version = useDocumentVersion(session);
  const selection = useSelection(session);
  const page = session.currentPage;
  const [expanded, setExpanded] = useState<Set<NodeId>>(() => new Set());
  const label = useNodeName();

  // Lo que se selecciona en el lienzo se ve en el panel: se despliegan sus contenedores.
  useEffect(() => {
    const needed = ancestorsToExpand(session.doc, page, selection);
    if (needed.every((id) => expanded.has(id))) return;
    setExpanded((current) => new Set([...current, ...needed]));
  }, [session, page, selection, expanded]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` cambia con cada cambio del documento.
  const items = useMemo(
    () => layerItems(session.doc, page, expanded),
    [session, page, expanded, version],
  );

  const { dragAndDropHooks } = useDragAndDrop<LayerItem>({
    getItems: (keys) =>
      [...keys].map((key) => ({ [LAYER_TYPE]: String(key), 'text/plain': String(key) })),
    getAllowedDropOperations: () => ['move'],
    shouldAcceptItemDrop: (target) => {
      const type = session.doc.has(String(target.key))
        ? session.doc.typeOf(String(target.key))
        : undefined;
      return (
        type === 'frame' ||
        type === 'component' ||
        type === 'componentSet' ||
        type === 'group' ||
        type === 'boolean'
      );
    },
    onMove: (event) => {
      const args = dropMove(
        session.doc,
        [...event.keys].map(String),
        String(event.target.key),
        event.target.dropPosition,
      );
      if (!args || session.gestureActive) return;
      try {
        session.execute(moveNodes, args);
      } catch (error) {
        if (!(error instanceof ModelError)) throw error;
      }
    },
  });

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Layers />}
        title={t`El documento está vacío`}
        description={t`Las capas que crees aparecerán aquí.`}
      />
    );
  }

  const onSelectionChange = (keys: 'all' | Set<Key>) => {
    if (keys === 'all') session.selectAll();
    else session.select([...keys].map(String));
  };

  return (
    <Virtualizer layout={ListLayout} layoutOptions={{ rowHeight: 28 }}>
      <Tree
        aria-label={t`Capas de la página`}
        className="layers-tree"
        items={items}
        selectionMode="multiple"
        selectionBehavior="replace"
        selectedKeys={new Set(selection)}
        onSelectionChange={onSelectionChange}
        expandedKeys={expanded}
        onExpandedChange={(keys) => setExpanded(new Set([...keys].map(String)))}
        dragAndDropHooks={dragAndDropHooks}
      >
        {function renderItem(item: LayerItem) {
          return (
            <TreeItem
              id={item.id}
              textValue={label(session, item.id)}
              hasChildItems={item.hasChildren}
              className="layer-item"
            >
              <LayerRow session={session} id={item.id} />
              <Collection items={item.children}>{renderItem}</Collection>
            </TreeItem>
          );
        }}
      </Tree>
    </Virtualizer>
  );
}

/** Nombre visible de un nodo: el suyo, o el de su tipo. */
export function useNodeName() {
  const { i18n } = useLinguiRuntime();
  return (session: Session, id: NodeId) => {
    const node = session.doc.get(id);
    if (!node) return '';
    const kind = NODE_KINDS[node.type];
    return node.name || (kind ? i18n._(kind.label) : node.type);
  };
}

function LayerRow({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const name = useNodeName()(session, id);
  const renaming = usePanelStore((state) => state.renaming === id);
  const setRenaming = usePanelStore((state) => state.setRenaming);
  const node = session.doc.get(id);
  if (!node) return null;
  // Una máscara se marca con su propio ícono, como en Figma.
  const Icon = 'isMask' in node && node.isMask ? VenetianMask : NODE_KINDS[node.type]?.Icon;
  const visible = 'visible' in node ? node.visible : true;
  const locked = 'locked' in node ? node.locked : false;
  const toggle = (props: Record<string, unknown>) => {
    if (!session.gestureActive) session.execute(updateNodes, { ids: [id], props });
  };

  return (
    <TreeItemContent>
      {({ hasChildItems, isExpanded, level }) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: el clic derecho es un atajo; con teclado, Mayús+F10.
        <div
          className="layer-row"
          onContextMenu={(event) => {
            event.preventDefault();
            if (!session.selection.includes(id)) session.select([id]);
            useContextMenu
              .getState()
              .show({ clientX: event.clientX, clientY: event.clientY, point: undefined, hits: [] });
          }}
          data-hidden={visible ? undefined : ''}
          data-component={
            node.type === 'component' || node.type === 'componentSet' || node.type === 'instance'
              ? ''
              : undefined
          }
          style={{ paddingInlineStart: `${4 + (level - 1) * 14}px` }}
        >
          {hasChildItems ? (
            <Button
              slot="chevron"
              className="layer-row__chevron"
              aria-label={isExpanded ? t`Plegar` : t`Desplegar`}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          ) : (
            <span className="layer-row__chevron" aria-hidden="true" />
          )}
          {Icon ? <Icon aria-hidden="true" className="layer-row__icon" /> : null}
          {renaming ? (
            <RenameInput
              label={t`Nombre de la capa`}
              value={node.name}
              onCommit={(value) => {
                setRenaming(undefined);
                if (value !== node.name) toggle({ name: value });
              }}
              onCancel={() => setRenaming(undefined)}
            />
          ) : (
            // biome-ignore lint/a11y/noStaticElementInteractions: el doble clic es un atajo; con teclado se renombra con F2.
            <span className="layer-row__name" onDoubleClick={() => setRenaming(id)}>
              {name}
            </span>
          )}
          <Button
            className="layer-row__toggle"
            data-active={locked ? '' : undefined}
            aria-label={locked ? t`Desbloquear ${name}` : t`Bloquear ${name}`}
            onPress={() => toggle({ locked: !locked })}
          >
            {locked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
          </Button>
          <Button
            className="layer-row__toggle"
            data-active={visible ? undefined : ''}
            aria-label={visible ? t`Ocultar ${name}` : t`Mostrar ${name}`}
            onPress={() => toggle({ visible: !visible })}
          >
            {visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
          </Button>
        </div>
      )}
    </TreeItemContent>
  );
}
