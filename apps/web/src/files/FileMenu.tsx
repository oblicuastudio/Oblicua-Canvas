import { useLingui } from '@lingui/react/macro';
import type { StoredDocument } from '@oblicua-canvas/sync';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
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
  SubmenuTrigger,
} from 'react-aria-components';
import { currentDocument, documentRepository, useSession } from '../document';
import { useToolStore } from '../tools';
import { useVersionsUi } from '../versions/actions';
import { useWebImport } from '../web-import/actions';
import { fileActions } from './actions';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Menú Archivo: nuevo, abrir, guardar, guardar como, exportar y los documentos recientes de
 * este dispositivo (ADR 0026).
 */
export function FileMenu() {
  const { t, i18n } = useLingui();
  const session = useSession();
  const readOnly = useToolStore((state) => state.readOnly);
  const [recent, setRecent] = useState<StoredDocument[]>([]);
  const mod = isMac() ? '⌘' : 'Ctrl+';
  const shift = isMac() ? '⇧' : 'Mayús+';
  const alt = isMac() ? '⌥' : 'Alt+';
  const date = new Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <MenuTrigger
      onOpenChange={(open) => {
        if (!open) return;
        void documentRepository()
          .then((repo) => repo.list())
          .then((list) =>
            setRecent([...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12)),
          )
          .catch(() => setRecent([]));
      }}
    >
      <Button className="file-menu__trigger">
        {t`Archivo`}
        <ChevronDown aria-hidden="true" className="file-menu__chevron" />
      </Button>
      <Popover className="file-menu__popover" placement="bottom start">
        <Menu
          className="file-menu"
          aria-label={t`Archivo`}
          onAction={(key) => {
            if (key === 'new') void fileActions.create();
            else if (key === 'open') void fileActions.open();
            else if (key === 'demo') void fileActions.openDemo();
            else if (key === 'place-image') void fileActions.placeImage();
            else if (key === 'import-web') useWebImport.getState().setOpen(true);
            else if (key === 'save') void fileActions.save();
            else if (key === 'save-as') void fileActions.save(true);
            else if (key === 'export' && session) void fileActions.exportNodes(session.selection);
            else if (key === 'version-save') useVersionsUi.getState().setOpen('save');
            else if (key === 'version-history') useVersionsUi.getState().setOpen('history');
          }}
        >
          <MenuItem id="new" className="file-menu__item">
            {t`Documento nuevo`}
          </MenuItem>
          <MenuItem id="open" className="file-menu__item">
            {t`Abrir…`}
            <Keyboard className="file-menu__keys">{`${mod}O`}</Keyboard>
          </MenuItem>
          <MenuItem id="demo" className="file-menu__item">
            {t`Abrir la demostración`}
          </MenuItem>
          <SubmenuTrigger>
            <MenuItem id="recent" className="file-menu__item">
              {t`Recientes`}
            </MenuItem>
            <Popover className="file-menu__popover" placement="end top">
              <Menu
                className="file-menu"
                aria-label={t`Documentos recientes`}
                items={recent}
                renderEmptyState={() => (
                  <p className="file-menu__empty">{t`Todavía no hay otros documentos`}</p>
                )}
                onAction={(key) => void fileActions.openStored(String(key))}
              >
                {(doc) => (
                  <MenuItem
                    id={doc.id}
                    className="file-menu__item"
                    textValue={doc.name || t`Sin título`}
                  >
                    <span className="file-menu__name">
                      {doc.name || t`Sin título`}
                      {doc.id === currentDocument()?.id ? ` · ${t`abierto`}` : ''}
                    </span>
                    <span className="file-menu__date">{date.format(doc.updatedAt)}</span>
                  </MenuItem>
                )}
              </Menu>
            </Popover>
          </SubmenuTrigger>
          <MenuItem id="place-image" className="file-menu__item" isDisabled={!session}>
            {t`Colocar una imagen…`}
            <Keyboard className="file-menu__keys">{`${mod}${shift}K`}</Keyboard>
          </MenuItem>
          <MenuItem id="import-web" className="file-menu__item" isDisabled={!session || readOnly}>
            {t`Importar una página web…`}
          </MenuItem>
          <Separator className="file-menu__separator" />
          <MenuSection>
            <Header className="visually-hidden">{t`Guardar`}</Header>
            <MenuItem id="save" className="file-menu__item">
              {t`Guardar`}
              <Keyboard className="file-menu__keys">{`${mod}S`}</Keyboard>
            </MenuItem>
            <MenuItem id="save-as" className="file-menu__item">
              {t`Guardar como…`}
              <Keyboard className="file-menu__keys">{`${mod}${shift}S`}</Keyboard>
            </MenuItem>
            <MenuItem
              id="export"
              className="file-menu__item"
              isDisabled={!session || session.selection.length === 0}
            >
              {t`Exportar la selección`}
              <Keyboard className="file-menu__keys">{`${mod}${shift}E`}</Keyboard>
            </MenuItem>
          </MenuSection>
          <Separator className="file-menu__separator" />
          <MenuSection>
            <Header className="visually-hidden">{t`Versiones`}</Header>
            <MenuItem
              id="version-save"
              className="file-menu__item"
              isDisabled={!session || readOnly}
            >
              {t`Guardar en el historial de versiones…`}
              <Keyboard className="file-menu__keys">{`${mod}${alt}S`}</Keyboard>
            </MenuItem>
            <MenuItem id="version-history" className="file-menu__item" isDisabled={!session}>
              {t`Ver el historial de versiones`}
            </MenuItem>
          </MenuSection>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
