import { useLingui } from '@lingui/react/macro';
import { Check } from 'lucide-react';
import type { Key } from 'react-aria-components';
import {
  Menu,
  MenuItem,
  MenuSection,
  Popover,
  Separator,
  SubmenuTrigger,
} from 'react-aria-components';
import { KeyCombo } from '../KeyCombo';
import type { KeyToken } from '../shortcuts';
import type { ZoomAction } from './navigation';
import { useViewStore } from './view-store';

type ViewKey = 'rulers' | 'outlines' | 'pixel-preview' | 'pixel-grid' | 'layout-guides';

/**
 * Menú Ver (H35, ADR 0051): reglas, contornos, vista previa y grilla de píxeles, y zoom, como
 * el menú Ver de Figma. Las opciones son interruptores: el menú queda abierto al cambiarlas.
 */
export function ViewMenu() {
  const { t } = useLingui();
  const view = useViewStore();
  const selected = new Set<ViewKey>();
  if (view.rulers) selected.add('rulers');
  if (view.outlines) selected.add('outlines');
  if (view.pixelPreview) selected.add('pixel-preview');
  if (view.pixelGrid) selected.add('pixel-grid');
  if (view.layoutGuides) selected.add('layout-guides');

  const toggles: { id: ViewKey; label: string; keys?: readonly KeyToken[] }[] = [
    { id: 'rulers', label: t`Reglas`, keys: ['shift', 'R'] },
    { id: 'layout-guides', label: t`Guías de los marcos`, keys: ['shift', 'G'] },
    { id: 'outlines', label: t`Modo contornos`, keys: ['mod', 'Y'] },
    { id: 'pixel-preview', label: t`Vista previa de píxeles` },
    { id: 'pixel-grid', label: t`Grilla de píxeles`, keys: ['shift', "'"] },
  ];
  const zooms: { id: ZoomAction; label: string; keys: readonly KeyToken[] }[] = [
    { id: 'in', label: t`Acercar`, keys: ['mod', '+'] },
    { id: 'out', label: t`Alejar`, keys: ['mod', '−'] },
    { id: 'reset', label: t`Zoom al 100 %`, keys: ['shift', '0'] },
    { id: 'fit-all', label: t`Ver todo`, keys: ['shift', '1'] },
    { id: 'fit-selection', label: t`Ver la selección`, keys: ['shift', '2'] },
  ];

  const onToggle = (keys: 'all' | Set<Key>) => {
    if (keys === 'all') return;
    const next = new Set([...keys].map(String));
    const flip = (key: ViewKey, on: boolean, toggle: () => void) => {
      if (next.has(key) !== on) toggle();
    };
    flip('rulers', view.rulers, view.toggleRulers);
    flip('outlines', view.outlines, view.toggleOutlines);
    flip('pixel-preview', view.pixelPreview, view.togglePixelPreview);
    flip('pixel-grid', view.pixelGrid, view.togglePixelGrid);
    flip('layout-guides', view.layoutGuides, view.toggleLayoutGuides);
  };

  return (
    <SubmenuTrigger>
      <MenuItem id="menu-view" className="file-menu__item">
        {t`Ver`}
      </MenuItem>
      <Popover className="file-menu__popover" placement="end top">
        <Menu className="file-menu" aria-label={t`Ver`}>
          <MenuSection
            selectionMode="multiple"
            selectedKeys={selected}
            onSelectionChange={onToggle}
            shouldCloseOnSelect={false}
          >
            {toggles.map((toggle) => (
              <MenuItem
                key={toggle.id}
                id={toggle.id}
                textValue={toggle.label}
                className="file-menu__item view-menu__toggle"
              >
                {({ isSelected }) => (
                  <>
                    <span className="view-menu__check" aria-hidden="true">
                      {isSelected ? <Check size={14} /> : null}
                    </span>
                    <span className="view-menu__label">{toggle.label}</span>
                    {toggle.keys ? (
                      <KeyCombo
                        combo={toggle.keys}
                        className="file-menu__keys context-menu__keys"
                      />
                    ) : null}
                  </>
                )}
              </MenuItem>
            ))}
          </MenuSection>
          <Separator className="file-menu__separator" />
          <MenuSection>
            {zooms.map((zoom) => (
              <MenuItem
                key={zoom.id}
                id={`zoom.${zoom.id}`}
                textValue={zoom.label}
                className="file-menu__item view-menu__toggle"
                onAction={() => useViewStore.getState().controller?.zoom(zoom.id)}
              >
                <span className="view-menu__check" aria-hidden="true" />
                <span className="view-menu__label">{zoom.label}</span>
                <KeyCombo combo={zoom.keys} className="file-menu__keys context-menu__keys" />
              </MenuItem>
            ))}
          </MenuSection>
        </Menu>
      </Popover>
    </SubmenuTrigger>
  );
}
