import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { Paint } from '@oblik/format';
import { Select } from '@oblik/ui';
import { Eye, EyeOff, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { ColorEditor } from './ColorEditor';
import { NumberField } from './NumberField';
import {
  addStop,
  convertPaint,
  defaultPaint,
  MIXED,
  type Mixed,
  PAINT_KINDS,
  type PaintKind,
  paintColor,
  removeStop,
  toHex,
} from './values';

const KIND_LABELS: Record<PaintKind, MessageDescriptor> = {
  solid: msg`Sólido`,
  'linear-gradient': msg`Gradiente lineal`,
  'radial-gradient': msg`Gradiente radial`,
  'angular-gradient': msg`Gradiente angular`,
  'diamond-gradient': msg`Gradiente diamante`,
};

export interface PaintListProps {
  /** "Relleno" o "Trazo": nombra la sección y cada pintura. */
  title: string;
  paints: Mixed<readonly Paint[]> | undefined;
  /** `key` identifica la pintura que se edita: cambios seguidos con la misma clave son un paso. */
  onChange: (paints: Paint[], key?: string) => void;
  /** Color de una pintura nueva. */
  newColor?: { r: number; g: number; b: number; a: number };
}

/** Lista de pinturas de un nodo (rellenos o trazos), la de más arriba primero. */
export function PaintList({ title, paints, onChange, newColor }: PaintListProps) {
  const { t } = useLingui();
  const list = paints === MIXED || paints === undefined ? [] : [...paints];
  const add = () =>
    onChange(paints === MIXED ? [defaultPaint(newColor)] : [...list, defaultPaint(newColor)]);

  return (
    <section className="prop-section" aria-label={title}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{title}</h3>
        <Button className="icon-button" aria-label={t`Agregar ${title}`} onPress={add}>
          <Plus aria-hidden="true" />
        </Button>
      </header>
      {paints === MIXED ? (
        <p className="prop-section__note">{t`Distintos en cada capa. Agrega uno para reemplazarlos.`}</p>
      ) : null}
      <ul className="paint-list">
        {list
          .map((paint, index) => ({ paint, index }))
          .reverse()
          .map(({ paint, index }) => (
            <PaintRow
              key={index}
              title={title}
              paint={paint}
              index={index}
              onChange={(next, key) => {
                const copy = [...list];
                copy[index] = next;
                onChange(copy, key);
              }}
              onRemove={() => onChange(list.filter((_, i) => i !== index))}
            />
          ))}
      </ul>
    </section>
  );
}

function PaintRow({
  title,
  paint,
  index,
  onChange,
  onRemove,
}: {
  title: string;
  paint: Paint;
  index: number;
  onChange: (paint: Paint, key?: string) => void;
  onRemove: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const color = paintColor(paint);
  const name = `${title} ${index + 1}`;
  const key = `${title}:${index}`;
  const visible = paint.type === 'solid' ? toHex(color) : i18n._(KIND_LABELS[paint.type]);
  const swatch =
    paint.type === 'solid'
      ? `rgb(${color.r * 255} ${color.g * 255} ${color.b * 255} / ${color.a})`
      : `linear-gradient(90deg, ${[...paint.stops]
          .sort((a, b) => a.position - b.position)
          .map(
            (s) =>
              `rgb(${s.color.r * 255} ${s.color.g * 255} ${s.color.b * 255} / ${s.color.a}) ${s.position * 100}%`,
          )
          .join(', ')})`;

  return (
    <li className="paint-row" data-hidden={paint.visible ? undefined : ''}>
      <DialogTrigger>
        <Button className="paint-row__swatch" aria-label={t`${visible}, editar ${name}`}>
          <span className="paint-row__chip" style={{ background: swatch }} />
          <span className="paint-row__label">{visible}</span>
        </Button>
        <Popover className="paint-popover" placement="left top" offset={8}>
          <Dialog className="paint-popover__dialog" aria-label={name}>
            <PaintEditor paint={paint} onChange={(next) => onChange(next, key)} />
          </Dialog>
        </Popover>
      </DialogTrigger>
      <NumberField
        label={t`Opacidad de ${name}`}
        prefix="%"
        value={Math.round(paint.opacity * 100)}
        mixedLabel=""
        minValue={0}
        maxValue={100}
        onChange={(next) => onChange({ ...paint, opacity: next / 100 }, `${key}:opacity`)}
      />
      <Button
        className="icon-button"
        aria-label={paint.visible ? t`Ocultar ${name}` : t`Mostrar ${name}`}
        onPress={() => onChange({ ...paint, visible: !paint.visible })}
      >
        {paint.visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
      </Button>
      <Button className="icon-button" aria-label={t`Quitar ${name}`} onPress={onRemove}>
        <Minus aria-hidden="true" />
      </Button>
    </li>
  );
}

/** Tipo de pintura y su color o sus paradas de gradiente. */
function PaintEditor({ paint, onChange }: { paint: Paint; onChange: (paint: Paint) => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const [stop, setStop] = useState(0);
  const kinds = PAINT_KINDS.map((id) => ({ id, label: i18n._(KIND_LABELS[id]) }));

  return (
    <div className="paint-editor">
      <Select
        label={t`Tipo de pintura`}
        hideLabel
        options={kinds}
        value={paint.type}
        onChange={(kind) => onChange(convertPaint(paint, kind))}
      />
      {paint.type === 'solid' ? (
        <ColorEditor
          value={paintColor(paint)}
          onChange={(color) => onChange({ ...paint, color })}
        />
      ) : (
        <>
          <fieldset className="paint-editor__stops">
            <legend className="visually-hidden">{t`Paradas del gradiente`}</legend>
            {paint.stops.map((s, i) => (
              <Button
                // biome-ignore lint/suspicious/noArrayIndexKey: las paradas no tienen id propio.
                key={i}
                className="paint-editor__stop"
                aria-pressed={i === stop}
                aria-label={t`Parada ${i + 1}`}
                style={{
                  background: `rgb(${s.color.r * 255} ${s.color.g * 255} ${s.color.b * 255} / ${s.color.a})`,
                }}
                onPress={() => setStop(i)}
              />
            ))}
            <Button
              className="icon-button"
              aria-label={t`Agregar parada`}
              onPress={() => onChange(addStop(paint))}
            >
              <Plus aria-hidden="true" />
            </Button>
            <Button
              className="icon-button"
              aria-label={t`Quitar parada`}
              isDisabled={paint.stops.length <= 2}
              onPress={() => {
                onChange(removeStop(paint, stop));
                setStop(0);
              }}
            >
              <Minus aria-hidden="true" />
            </Button>
          </fieldset>
          {paint.stops[stop] ? (
            <>
              <NumberField
                label={t`Posición de la parada`}
                prefix="%"
                value={Math.round((paint.stops[stop]?.position ?? 0) * 100)}
                mixedLabel=""
                minValue={0}
                maxValue={100}
                onChange={(next) =>
                  onChange({
                    ...paint,
                    stops: paint.stops.map((s, i) =>
                      i === stop ? { ...s, position: next / 100 } : s,
                    ),
                  })
                }
              />
              <ColorEditor
                value={{ ...paint.stops[stop].color }}
                onChange={(color) =>
                  onChange({
                    ...paint,
                    stops: paint.stops.map((s, i) => (i === stop ? { ...s, color } : s)),
                  })
                }
              />
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
