import { useLingui } from '@lingui/react/macro';
import {
  activateLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblicua-canvas/i18n';
import { Check, ChevronDown } from 'lucide-react';
import {
  Button,
  Keyboard,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Separator,
  SubmenuTrigger,
} from 'react-aria-components';
import { ViewMenu } from '../canvas/ViewMenu';
import { useViewStore } from '../canvas/view-store';
import { FileMenu } from '../files/FileMenu';
import { goHome } from '../home/actions';
import { PluginsMenu } from '../plugins/PluginsMenu';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Menú del archivo (ADR 0062), bajo su nombre arriba a la izquierda, como el de Figma: ir al
 * inicio, acciones rápidas, Archivo, Plugins y Ver como submenús, atajos e idioma.
 */
export function MainMenu({ documentName, locale }: { documentName: string; locale: Locale }) {
  const { t } = useLingui();
  const mod = isMac() ? '⌘' : 'Ctrl+';
  const name = documentName || t`Sin título`;
  return (
    <MenuTrigger>
      <Button className="topbar__file" aria-label={t`Menú del archivo ${name}`}>
        <span className="topbar__file-name">{name}</span>
        <ChevronDown aria-hidden="true" className="topbar__file-chevron" />
      </Button>
      <Popover className="file-menu__popover" placement="bottom start" offset={6}>
        <Menu
          className="file-menu"
          aria-label={t`Menú del archivo`}
          onAction={(key) => {
            if (key === 'home') void goHome();
            else if (key === 'palette') useViewStore.getState().setPaletteOpen(true);
            else if (key === 'help') useViewStore.getState().setHelpOpen(true);
          }}
        >
          <MenuItem id="home" className="file-menu__item">
            {t`Ir al inicio`}
          </MenuItem>
          <MenuItem id="palette" className="file-menu__item">
            {t`Acciones rápidas…`}
            <Keyboard className="file-menu__keys">{`${mod}/`}</Keyboard>
          </MenuItem>
          <Separator className="file-menu__separator" />
          <FileMenu />
          <PluginsMenu />
          <ViewMenu />
          <Separator className="file-menu__separator" />
          <MenuItem id="help" className="file-menu__item">
            {t`Atajos de teclado`}
            <Keyboard className="file-menu__keys">{`${mod}${isMac() ? '⇧' : 'Mayús+'}?`}</Keyboard>
          </MenuItem>
          <SubmenuTrigger>
            <MenuItem id="language" className="file-menu__item">
              {t`Idioma`}
            </MenuItem>
            <Popover className="file-menu__popover" placement="end top">
              <Menu
                className="file-menu"
                aria-label={t`Idioma`}
                onAction={(key) => {
                  const next = String(key) as Locale;
                  void activateLocale(next).then(() => rememberLocale(next));
                }}
              >
                {LOCALES.map((id) => (
                  <MenuItem
                    key={id}
                    id={id}
                    className="file-menu__item"
                    textValue={LOCALE_NAMES[id]}
                  >
                    <span className="file-menu__name">{LOCALE_NAMES[id]}</span>
                    {id === locale ? <Check size={14} aria-label={t`Elegido`} /> : null}
                  </MenuItem>
                ))}
              </Menu>
            </Popover>
          </SubmenuTrigger>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
