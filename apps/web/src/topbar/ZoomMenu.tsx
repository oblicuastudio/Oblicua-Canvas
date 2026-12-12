import { useLingui } from '@lingui/react/macro';
import type { Locale } from '@oblicua-canvas/i18n';
import { ChevronDown } from 'lucide-react';
import { Button, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import type { ZoomAction } from '../canvas/navigation';
import { useViewStore } from '../canvas/view-store';
import { KeyCombo } from '../KeyCombo';
import type { KeyToken } from '../shortcuts';

/** "100 %" en español, "100%" en inglés; con un decimal por debajo del 10 %. */
export function formatZoom(zoom: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: zoom < 0.1 ? 1 : 0,
  }).format(zoom);
}

/** Zoom arriba a la derecha (ADR 0062), como en Figma: el porcentaje y sus acciones. */
export function ZoomMenu({ locale }: { locale: Locale }) {
  const { t } = useLingui();
  const zoom = formatZoom(
    useViewStore((state) => state.zoom),
    locale,
  );
  const actions: { id: ZoomAction; label: string; keys: readonly KeyToken[] }[] = [
    { id: 'in', label: t`Acercar`, keys: ['mod', '+'] },
    { id: 'out', label: t`Alejar`, keys: ['mod', '−'] },
    { id: 'reset', label: t`Zoom al 100 %`, keys: ['shift', '0'] },
    { id: 'fit-all', label: t`Ver todo`, keys: ['shift', '1'] },
    { id: 'fit-selection', label: t`Ver la selección`, keys: ['shift', '2'] },
  ];
  return (
    <MenuTrigger>
      <Button className="zoom-menu" data-testid="zoom" aria-label={t`Zoom: ${zoom}`}>
        <span>{zoom}</span>
        <ChevronDown aria-hidden="true" />
      </Button>
      <Popover className="file-menu__popover" placement="bottom end" offset={6}>
        <Menu
          className="file-menu"
          aria-label={t`Zoom`}
          onAction={(key) => useViewStore.getState().controller?.zoom(key as ZoomAction)}
        >
          {actions.map((action) => (
            <MenuItem
              key={action.id}
              id={action.id}
              className="file-menu__item"
              textValue={action.label}
            >
              <span className="file-menu__name">{action.label}</span>
              <KeyCombo combo={action.keys} className="file-menu__keys context-menu__keys" />
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
