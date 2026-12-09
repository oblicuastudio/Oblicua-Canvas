import { useLingui } from '@lingui/react/macro';
import { type NodeId, type Session, updateNodes } from '@oblicua-canvas/core';
import type { ExportSetting } from '@oblicua-canvas/format';
import { Select, Button as UiButton } from '@oblicua-canvas/ui';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'react-aria-components';
import { DEFAULT_EXPORT, fileActions } from '../../files/actions';
import { IconChoice } from './IconChoice';
import { commonValue, MIXED } from './values';

const SCALES = [0.5, 0.75, 1, 1.5, 2, 3, 4] as const;

/**
 * Exportar (como la sección Export de Figma): cada capa guarda sus configuraciones (formato,
 * escala y sufijo, en `exportSettings`) y el botón exporta la selección con todas ellas.
 * Sin configuraciones, exporta un PNG a 1×.
 */
export function ExportSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const value = commonValue(session.doc, ids, (node) =>
    'exportSettings' in node ? node.exportSettings : undefined,
  );
  if (value === undefined) return null;
  const settings = value === MIXED ? [] : value;
  const set = (next: ExportSetting[]) =>
    !session.gestureActive &&
    session.execute(updateNodes, { ids, props: { exportSettings: next } });
  const replace = (index: number, patch: Partial<ExportSetting>) =>
    set(settings.map((setting, i) => (i === index ? { ...setting, ...patch } : setting)));
  const first = ids[0] === undefined ? undefined : session.doc.get(ids[0]);
  const name = ids.length === 1 ? first?.name || t`la capa` : t`${ids.length} capas`;

  return (
    <section className="prop-section" aria-label={t`Exportar`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Exportar`}</h3>
        <Button
          className="icon-button"
          aria-label={t`Agregar una exportación`}
          onPress={() => {
            // Como Figma: la siguiente escala sin usar (1×, 2×, 3×…).
            const used = new Set(settings.map((setting) => setting.scale));
            const scale = [1, 2, 3, 4, 0.5].find((s) => !used.has(s)) ?? 1;
            set([
              ...settings,
              { ...DEFAULT_EXPORT, scale, suffix: scale === 1 ? '' : `@${scale}x` },
            ]);
          }}
        >
          <Plus aria-hidden="true" />
        </Button>
      </header>
      {value === MIXED ? (
        <p className="prop-section__note">{t`Las capas tienen exportaciones distintas.`}</p>
      ) : null}
      {settings.map((setting, index) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: las configuraciones no tienen id propio.
          key={index}
          className="export-row"
          {...(setting.format === 'pdf' ? { 'data-vector': '' } : {})}
        >
          {/* El PDF es vectorial: no tiene escala (como en Figma). */}
          {setting.format === 'pdf' ? null : (
            <Select
              label={t`Escala`}
              hideLabel
              options={SCALES.map((scale) => ({ id: String(scale), label: `${scale}×` }))}
              value={String(SCALES.includes(setting.scale as never) ? setting.scale : 1)}
              onChange={(next) => replace(index, { scale: Number(next) })}
            />
          )}
          <SuffixInput
            value={setting.suffix}
            label={t`Sufijo del archivo`}
            onChange={(suffix) => replace(index, { suffix })}
          />
          <IconChoice
            label={t`Formato`}
            options={[
              { id: 'png', label: 'PNG' },
              { id: 'svg', label: 'SVG' },
              { id: 'pdf', label: 'PDF' },
            ]}
            value={setting.format}
            onChange={(format) => replace(index, { format })}
          />
          <Button
            className="icon-button"
            aria-label={t`Quitar la exportación ${index + 1}`}
            onPress={() => set(settings.filter((_, i) => i !== index))}
          >
            <Minus aria-hidden="true" />
          </Button>
        </div>
      ))}
      <UiButton className="export-button" onPress={() => void fileActions.exportNodes(ids)}>
        {t`Exportar ${name}`}
      </UiButton>
    </section>
  );
}

function SuffixInput({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    setDraft(undefined);
    if (draft !== value) onChange(draft.trim());
  };
  return (
    <input
      className="text-field__input"
      aria-label={label}
      placeholder={label}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
      onBlur={commit}
    />
  );
}
