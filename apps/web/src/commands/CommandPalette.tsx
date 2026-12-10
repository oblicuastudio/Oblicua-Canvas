import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Autocomplete,
  Collection,
  Dialog,
  Header,
  Input,
  Menu,
  MenuItem,
  MenuSection,
  Modal,
  ModalOverlay,
  SearchField,
  Text,
} from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { KeyCombo } from '../KeyCombo';
import { pluginActions } from '../plugins/actions';
import { usePlugins } from '../plugins/store';
import { readRecent, rememberRecent } from './recent';
import { buildCommands, type PaletteCommand } from './registry';
import { search } from './search';

/** Cuántos resultados se muestran como máximo al buscar. */
const MAX_RESULTS = 60;

interface Section {
  id: string;
  title: string;
  items: PaletteCommand[];
}

/**
 * Acciones rápidas (ADR 0048): Ctrl/⌘+/ o Ctrl/⌘+P abren un buscador de todo lo que el editor
 * sabe hacer (comandos, herramientas, plugins y páginas), como en Figma.
 */
export function CommandPalette({ session }: { session: Session | undefined }) {
  const { t } = useLingui();
  const open = useViewStore((state) => state.paletteOpen);
  const setOpen = useViewStore((state) => state.setPaletteOpen);
  const catalog = usePlugins((state) => state.catalog);
  const [query, setQuery] = useState('');

  // Los plugins instalados aparecen en la búsqueda; el catálogo se carga la primera vez.
  useEffect(() => {
    if (open && !usePlugins.getState().catalogLoaded) void pluginActions.refresh();
  }, [open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: el catálogo cambia los plugins listados.
  const commands = useMemo(
    () => (open ? buildCommands({ session, controller: useViewStore.getState().controller }) : []),
    [open, session, catalog],
  );

  const sections = useMemo<Section[]>(() => {
    if (query.trim() !== '') {
      const results = search(query, commands).slice(0, MAX_RESULTS);
      return results.length > 0 ? [{ id: 'results', title: t`Resultados`, items: results }] : [];
    }
    const byId = new Map(commands.map((command) => [command.id, command]));
    const recent = readRecent()
      .map((id) => byId.get(id))
      .filter((command): command is PaletteCommand => command !== undefined);
    const rest = commands.filter((command) => !recent.includes(command));
    return [
      ...(recent.length > 0 ? [{ id: 'recent', title: t`Recientes`, items: recent }] : []),
      { id: 'all', title: t`Todas las acciones`, items: rest },
    ];
  }, [query, commands, t]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const runCommand = (id: string) => {
    const command = commands.find((candidate) => candidate.id === id);
    close();
    if (!command) return;
    rememberRecent(command.id);
    // Después de cerrar: el foco vuelve al lienzo y la acción puede abrir otro diálogo.
    setTimeout(command.run, 0);
  };

  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      isDismissable
      className="palette__overlay"
    >
      <Modal className="palette__modal">
        <Dialog className="palette" aria-label={t`Acciones rápidas`}>
          <Autocomplete inputValue={query} onInputChange={setQuery}>
            <SearchField
              className="palette__search"
              aria-label={t`Buscar acciones`}
              autoFocus
              // Esc con texto lo borra; sin texto, cierra (lo atiende el diálogo).
            >
              <Search size={16} aria-hidden="true" />
              <Input
                className="palette__input"
                placeholder={t`Buscar acciones, herramientas, plugins y páginas…`}
              />
            </SearchField>
            <Menu
              className="palette__list"
              aria-label={t`Acciones`}
              onAction={(key) => runCommand(String(key))}
              renderEmptyState={() => <p className="palette__empty">{t`Sin resultados`}</p>}
            >
              {sections.map((section) => (
                <MenuSection key={section.id} id={section.id} className="palette__section">
                  <Header className="palette__header">{section.title}</Header>
                  <Collection items={section.items}>
                    {(command) => (
                      <MenuItem id={command.id} textValue={command.label} className="palette__item">
                        <Text slot="label" className="palette__label">
                          {command.label}
                        </Text>
                        <Text slot="description" className="palette__section-name">
                          {command.section}
                        </Text>
                        {command.keys?.[0] ? (
                          <KeyCombo combo={command.keys[0]} className="palette__keys" />
                        ) : null}
                      </MenuItem>
                    )}
                  </Collection>
                </MenuSection>
              ))}
            </Menu>
          </Autocomplete>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
