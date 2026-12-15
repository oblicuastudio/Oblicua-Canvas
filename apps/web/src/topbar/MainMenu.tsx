import { useLingui } from '@lingui/react/macro';
import { updateNodes } from '@oblicua-canvas/core';
import {
  activateLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblicua-canvas/i18n';
import { Check, ChevronDown } from 'lucide-react';
import { useState } from 'react';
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
import { useCollabStore } from '../collab/collab';
import { useSession } from '../document';
import { FileMenu } from '../files/FileMenu';
import { goHome } from '../home/actions';
import { PluginsMenu } from '../plugins/PluginsMenu';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Nombre del archivo y su menú (ADR 0062 y 0080), arriba a la izquierda. Un clic en el nombre
 * lo deja escribir (Enter guarda, Esc cancela, como en Figma); la flecha abre el menú: ir al
 * inicio, acciones rápidas, Archivo, Plugins y Ver como submenús, atajos e idioma.
 */
export function MainMenu({ documentName, locale }: { documentName: string; locale: Locale }) {
  const { t } = useLingui();
  const mod = isMac() ? '⌘' : 'Ctrl+';
  const name = documentName || t`Sin título`;
  const session = useSession();
  const readOnly = useCollabStore((state) => state.readOnly);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const save = () => {
    setEditing(false);
    const next = draft.trim();
    if (!session || !next || next === documentName) return;
    session.execute(updateNodes, { ids: [session.doc.rootId], props: { name: next } });
  };

  return (
    <div className="topbar__file">
      {editing ? (
        <input
          className="topbar__file-input"
          aria-label={t`Nombre del archivo`}
          value={draft}
          maxLength={200}
          // biome-ignore lint/a11y/noAutofocus: se abre a pedido, para escribir el nombre.
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            else if (event.key === 'Escape') {
              setDraft(documentName);
              setEditing(false);
            }
            event.stopPropagation();
          }}
        />
      ) : (
        <Button
          className="topbar__file-name-button"
          aria-label={t`Renombrar el archivo ${name}`}
          isDisabled={readOnly || !session}
          onPress={() => {
            setDraft(documentName);
            setEditing(true);
          }}
        >
          <span className="topbar__file-name">{name}</span>
        </Button>
      )}
      <MenuTrigger>
        <Button className="topbar__file-menu" aria-label={t`Menú del archivo ${name}`}>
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
    </div>
  );
}
