import { useLingui } from '@lingui/react/macro';
import { ChevronDown } from 'lucide-react';
import {
  Button,
  Header,
  Keyboard,
  Menu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Popover,
  Separator,
} from 'react-aria-components';
import { useSession } from '../document';
import { useToolStore } from '../tools';
import { pluginActions } from './actions';
import { usePlugins } from './store';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Menú Plugins (como el de Figma): los plugins instalados, "Ejecutar el último", importar y
 * administrar. Ejecutar necesita un documento abierto y editable. La lista se lee del
 * dispositivo al abrir el menú (la primera vez baja también el motor de plugins).
 */
export function PluginsMenu() {
  const { t } = useLingui();
  const session = useSession();
  const readOnly = useToolStore((state) => state.readOnly);
  const catalog = usePlugins((state) => state.catalog);
  const loaded = usePlugins((state) => state.catalogLoaded);
  const lastId = usePlugins((state) => state.lastId);
  const setManageOpen = usePlugins((state) => state.setManageOpen);
  const canRun = session !== undefined && !readOnly;
  const hasLast = lastId !== undefined && catalog.some((entry) => entry.manifest.id === lastId);
  const keys = isMac() ? '⌘⌥P' : 'Ctrl+Alt+P';

  return (
    <MenuTrigger
      onOpenChange={(open) => {
        if (open) void pluginActions.refresh();
      }}
    >
      <Button className="file-menu__trigger">
        {t`Plugins`}
        <ChevronDown aria-hidden="true" className="file-menu__chevron" />
      </Button>
      <Popover className="file-menu__popover" placement="bottom start">
        <Menu
          className="file-menu"
          aria-label={t`Plugins`}
          onAction={(key) => {
            const id = String(key);
            if (id === 'last') void pluginActions.runLast();
            else if (id === 'import') void pluginActions.importFiles();
            else if (id === 'manage') setManageOpen(true);
            else if (id.startsWith('run:')) void pluginActions.run(id.slice(4));
          }}
        >
          <MenuSection>
            <Header className="visually-hidden">{t`Plugins instalados`}</Header>
            {loaded ? (
              catalog.map((entry) => (
                <MenuItem
                  key={entry.manifest.id}
                  id={`run:${entry.manifest.id}`}
                  className="file-menu__item"
                  isDisabled={!canRun}
                  textValue={entry.manifest.name}
                >
                  {entry.manifest.name}
                </MenuItem>
              ))
            ) : (
              <MenuItem id="loading" className="file-menu__item" isDisabled>
                {t`Cargando…`}
              </MenuItem>
            )}
          </MenuSection>
          <MenuItem id="last" className="file-menu__item" isDisabled={!canRun || !hasLast}>
            {t`Ejecutar el último`}
            <Keyboard className="file-menu__keys">{keys}</Keyboard>
          </MenuItem>
          <Separator className="file-menu__separator" />
          <MenuItem id="import" className="file-menu__item">
            {t`Importar plugin desde archivos…`}
          </MenuItem>
          <MenuItem id="manage" className="file-menu__item">
            {t`Administrar plugins…`}
          </MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
