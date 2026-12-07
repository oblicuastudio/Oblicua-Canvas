import { useLingui } from '@lingui/react/macro';
import { ChevronDown, HardDrive } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  ComboBox,
  Input,
  ListBox,
  ListBoxItem,
  ListLayout,
  Popover,
  Virtualizer,
} from 'react-aria-components';
import type { FamilyInfo, FontService } from '../../fonts/service';

/**
 * Selector de familia con buscador: las fuentes incluidas, el catálogo de Google Fonts y las
 * del equipo (si el navegador lo permite). La lista es virtual: el catálogo tiene casi dos
 * mil familias. Buscar no hace pedidos: el catálogo va con la app.
 */
export function FontPicker({
  value,
  fonts,
  onChange,
}: {
  /** Familia actual; `null` si los textos tienen familias distintas. */
  value: string | null;
  fonts: FontService | undefined;
  onChange: (family: string) => void;
}) {
  const { t } = useLingui();
  const [query, setQuery] = useState<string | undefined>(undefined);
  const version = fonts?.version ?? -1;
  // biome-ignore lint/correctness/useExhaustiveDependencies: la lista cambia con la versión del servicio.
  const all = useMemo(() => fonts?.families() ?? [], [fonts, version]);
  const filtered = useMemo(() => {
    const text = (query ?? '').trim().toLowerCase();
    if (!text) return all;
    const starts = all.filter((info) => info.family.toLowerCase().startsWith(text));
    const contains = all.filter(
      (info) =>
        !info.family.toLowerCase().startsWith(text) && info.family.toLowerCase().includes(text),
    );
    return [...starts, ...contains];
  }, [all, query]);
  const origin = (info: FamilyInfo) =>
    info.origin === 'bundled' ? t`Incluida` : info.origin === 'local' ? t`Equipo` : 'Google';

  return (
    <div className="font-picker">
      <ComboBox
        className="font-picker__combo"
        aria-label={t`Fuente`}
        items={filtered}
        inputValue={query ?? value ?? ''}
        onInputChange={setQuery}
        menuTrigger="focus"
        allowsEmptyCollection
        selectedKey={value}
        onSelectionChange={(key) => {
          setQuery(undefined);
          if (typeof key === 'string') onChange(key);
        }}
        onOpenChange={(open) => {
          if (!open) setQuery(undefined);
        }}
      >
        <div className="font-picker__field">
          <Input
            className="font-picker__input"
            placeholder={value === null ? t`Mixto` : t`Buscar una fuente`}
          />
          <Button className="font-picker__button" aria-label={t`Mostrar las fuentes`}>
            <ChevronDown aria-hidden="true" className="font-picker__chevron" />
          </Button>
        </div>
        <Popover className="font-picker__popover" placement="bottom start" offset={4}>
          <Virtualizer layout={ListLayout} layoutOptions={{ rowHeight: 28 }}>
            <ListBox
              className="font-picker__list"
              renderEmptyState={() => (
                <p className="font-picker__empty">{t`No hay fuentes con ese nombre`}</p>
              )}
            >
              {(info: FamilyInfo) => (
                <ListBoxItem
                  id={info.family}
                  textValue={info.family}
                  className="font-picker__option"
                >
                  <span className="font-picker__name">{info.family}</span>
                  <span className="font-picker__origin">{origin(info)}</span>
                </ListBoxItem>
              )}
            </ListBox>
          </Virtualizer>
        </Popover>
      </ComboBox>
      {fonts?.localFonts === 'prompt' ? (
        <Button className="font-picker__local" onPress={() => void fonts.enableLocalFonts()}>
          <HardDrive aria-hidden="true" className="font-picker__local-icon" />
          {t`Usar las fuentes del equipo`}
        </Button>
      ) : null}
    </div>
  );
}
