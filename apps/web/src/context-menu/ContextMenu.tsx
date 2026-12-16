import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import { Fragment, useMemo, useRef } from 'react';
import {
  Menu,
  MenuItem,
  MenuSection,
  Popover,
  Separator,
  SubmenuTrigger,
} from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { buildCommands, type PaletteCommand } from '../commands/registry';
import { KeyCombo } from '../KeyCombo';
import { useNodeName } from '../panels/LayersPanel';
import { type ContextMenuRequest, useContextMenu } from './store';

/**
 * Menú contextual (H34, ADR 0050): clic derecho en el lienzo o en una capa, o la tecla de menú
 * (Mayús+F10). Se arma con el mismo registro que las acciones rápidas, así que cada opción hace
 * exactamente lo mismo que su atajo y solo aparece si se puede usar.
 */

/** Grupos con capas elegidas, en el orden del menú de Figma. */
const WITH_SELECTION: readonly (readonly string[])[] = [
  ['clipboard.copy', 'clipboard.cut', 'clipboard.paste', 'properties.copy', 'properties.paste'],
  ['arrange.front', 'arrange.back'],
  [
    'arrange.group',
    'arrange.ungroup',
    'arrange.section',
    'arrange.unsection',
    'layout.add',
    'layout.remove',
    'arrange.flatten',
    'arrange.mask',
    'arrange.component',
    'arrange.detach',
  ],
  ['arrange.toggle-visible', 'arrange.toggle-locked', 'arrange.rename', 'ai.texts'],
  ['select.inverse', 'zoom.fit-selection'],
  ['file.export'],
];

/** Grupos sin selección (clic en el vacío). */
const WITHOUT_SELECTION: readonly (readonly string[])[] = [
  ['clipboard.paste'],
  ['select.all', 'zoom.fit-all', 'zoom.reset', 'view.rulers'],
  ['view.shortcuts'],
];

const SIMILAR = [
  'select.similar.properties',
  'select.similar.fill',
  'select.similar.stroke',
  'select.similar.effect',
  'select.similar.font',
  'select.similar.instance',
];

export function ContextMenu({ session }: { session: Session | undefined }) {
  const request = useContextMenu((state) => state.request);
  if (!request || !session) return null;
  // Un menú nuevo en cada clic: se ubica donde se pidió.
  return (
    <ContextMenuPopover
      key={`${request.clientX},${request.clientY}`}
      session={session}
      request={request}
    />
  );
}

function ContextMenuPopover({
  session,
  request,
}: {
  session: Session;
  request: ContextMenuRequest;
}) {
  const { t } = useLingui();
  const close = useContextMenu((state) => state.close);
  const anchor = useRef<HTMLDivElement>(null);
  const name = useNodeName();

  const commands = useMemo(() => {
    const list = buildCommands({
      session,
      controller: useViewStore.getState().controller,
      point: request.point,
    });
    return new Map(list.map((command) => [command.id, command]));
  }, [session, request]);

  const selected = session.selection.length > 0;
  const groups = (selected ? WITH_SELECTION : WITHOUT_SELECTION)
    .map((ids) => ids.map((id) => commands.get(id)).filter((c): c is PaletteCommand => !!c))
    .filter((items) => items.length > 0);
  const similar = SIMILAR.map((id) => commands.get(id)).filter(
    (c): c is PaletteCommand => c !== undefined,
  );
  // Capas bajo el puntero que todavía existen, para "Seleccionar capa".
  const layers = request.hits.filter((id) => session.doc.has(id)).slice(0, 12);
  const plugins = [...commands.values()].filter((c) => c.id.startsWith('plugin.run.'));

  const run = (command: PaletteCommand | undefined) => {
    close();
    // Después de cerrar: el foco vuelve al lienzo y la acción puede abrir un diálogo.
    if (command) setTimeout(command.run, 0);
  };

  const item = (command: PaletteCommand) => (
    <MenuItem
      key={command.id}
      id={command.id}
      textValue={command.label}
      className="file-menu__item"
      onAction={() => run(command)}
    >
      <span>{command.label}</span>
      {command.keys?.[0] ? (
        <KeyCombo combo={command.keys[0]} className="file-menu__keys context-menu__keys" />
      ) : null}
    </MenuItem>
  );

  return (
    <>
      <div
        ref={anchor}
        aria-hidden="true"
        className="context-menu__anchor"
        style={{ left: request.clientX, top: request.clientY }}
      />
      <Popover
        triggerRef={anchor}
        isOpen
        onOpenChange={(open) => {
          if (!open) close();
        }}
        placement="bottom start"
        offset={2}
        className="file-menu__popover context-menu"
      >
        <Menu className="file-menu" aria-label={t`Menú contextual`} autoFocus="first">
          {groups.map((items, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: los grupos son fijos para este menú.
            <Fragment key={index}>
              {index > 0 ? <Separator className="file-menu__separator" /> : null}
              <MenuSection>{items.map(item)}</MenuSection>
            </Fragment>
          ))}
          {selected && similar.length > 0 ? (
            <SubmenuTrigger>
              <MenuItem id="similar" className="file-menu__item">
                {t`Seleccionar lo igual`}
              </MenuItem>
              <Popover className="file-menu__popover" placement="end top">
                <Menu className="file-menu" aria-label={t`Seleccionar lo igual`}>
                  {similar.map(item)}
                </Menu>
              </Popover>
            </SubmenuTrigger>
          ) : null}
          {layers.length > 1 ? (
            <SubmenuTrigger>
              <MenuItem id="layers" className="file-menu__item">
                {t`Seleccionar capa`}
              </MenuItem>
              <Popover className="file-menu__popover" placement="end top">
                <Menu className="file-menu" aria-label={t`Seleccionar capa`}>
                  {layers.map((id) => (
                    <MenuItem
                      key={id}
                      id={`layer.${id}`}
                      className="file-menu__item"
                      textValue={name(session, id)}
                      onAction={() => {
                        close();
                        session.select([id]);
                      }}
                    >
                      {name(session, id)}
                    </MenuItem>
                  ))}
                </Menu>
              </Popover>
            </SubmenuTrigger>
          ) : null}
          {plugins.length > 0 ? (
            <SubmenuTrigger>
              <MenuItem id="plugins" className="file-menu__item">
                {t`Plugins`}
              </MenuItem>
              <Popover className="file-menu__popover" placement="end top">
                <Menu className="file-menu" aria-label={t`Plugins`}>
                  {plugins.map(item)}
                </Menu>
              </Popover>
            </SubmenuTrigger>
          ) : null}
          <Separator className="file-menu__separator" />
          <MenuItem
            id="palette"
            className="file-menu__item"
            textValue={t`Acciones rápidas…`}
            onAction={() => {
              close();
              setTimeout(() => useViewStore.getState().setPaletteOpen(true), 0);
            }}
          >
            <span>{t`Acciones rápidas…`}</span>
            <KeyCombo combo={['mod', '/']} className="file-menu__keys context-menu__keys" />
          </MenuItem>
        </Menu>
      </Popover>
    </>
  );
}
