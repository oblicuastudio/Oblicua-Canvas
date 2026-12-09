import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { NodeId, Session } from '@oblicua-canvas/core';
import type { Effect } from '@oblicua-canvas/format';
import { Select } from '@oblicua-canvas/ui';
import { CircleDashed, Expand, Eye, EyeOff, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { ColorEditor } from './ColorEditor';
import { NumberField } from './NumberField';
import { appliedStyleId, StyleMenu, StyleRow } from './StylePicker';
import { MIXED, type Mixed } from './values';
import { WindowHeader } from './WindowHeader';

export type EffectKind = Effect['type'];

const EFFECT_LABELS: Record<EffectKind, MessageDescriptor> = {
  'drop-shadow': msg`Sombra exterior`,
  'inner-shadow': msg`Sombra interior`,
  'layer-blur': msg`Desenfoque de capa`,
  'background-blur': msg`Desenfoque de fondo`,
};

const EFFECT_KINDS = Object.keys(EFFECT_LABELS) as EffectKind[];

/** El efecto que agrega "+": una sombra exterior negra al 25 %, 4 px abajo (como Figma). */
export function defaultEffect(kind: EffectKind = 'drop-shadow'): Effect {
  if (kind === 'layer-blur' || kind === 'background-blur') {
    return { type: kind, radius: 4, visible: true };
  }
  return {
    type: kind,
    color: { r: 0, g: 0, b: 0, a: 0.25 },
    offset: { x: 0, y: 4 },
    radius: 4,
    spread: 0,
    visible: true,
    blendMode: 'normal',
  };
}

/** Cambia el tipo de un efecto conservando el desenfoque (y, entre sombras, todo lo demás). */
export function convertEffect(effect: Effect, kind: EffectKind): Effect {
  if (effect.type === kind) return effect;
  const next = defaultEffect(kind);
  if ('color' in effect && 'color' in next) {
    return { ...effect, type: next.type };
  }
  return { ...next, radius: effect.radius, visible: effect.visible };
}

export interface EffectsSectionProps {
  effects: Mixed<readonly Effect[]> | undefined;
  /** `key` identifica el efecto que se edita: cambios seguidos con la misma clave son un paso. */
  onChange: (effects: Effect[], key?: string) => void;
  /** Para aplicar estilos de efectos a las capas elegidas. */
  tokens?: { session: Session; ids: readonly NodeId[] };
}

/** Efectos de las capas: sombras y desenfoques, en el orden en que se aplican. */
export function EffectsSection({ effects, onChange, tokens }: EffectsSectionProps) {
  const { t } = useLingui();
  const list = effects === MIXED || effects === undefined ? [] : [...effects];
  const add = () => onChange(effects === MIXED ? [defaultEffect()] : [...list, defaultEffect()]);

  const styleId = tokens ? appliedStyleId(tokens.session, tokens.ids, 'effect') : undefined;

  return (
    <section className="prop-section" aria-label={t`Efectos`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Efectos`}</h3>
        <span className="prop-section__actions">
          {tokens ? (
            <StyleMenu
              session={tokens.session}
              ids={tokens.ids}
              kind="effect"
              label={t`Estilos de efectos`}
            />
          ) : null}
          {styleId === undefined ? (
            <Button className="icon-button" aria-label={t`Agregar un efecto`} onPress={add}>
              <Plus aria-hidden="true" />
            </Button>
          ) : null}
        </span>
      </header>
      {tokens && styleId !== undefined ? (
        <StyleRow session={tokens.session} ids={tokens.ids} kind="effect" styleId={styleId} />
      ) : null}
      {effects === MIXED ? (
        <p className="prop-section__note">{t`Distintos en cada capa. Agrega uno para reemplazarlos.`}</p>
      ) : null}
      <ul className="paint-list" hidden={styleId !== undefined}>
        {list.map((effect, index) => (
          <EffectRow
            // biome-ignore lint/suspicious/noArrayIndexKey: los efectos no tienen id propio.
            key={index}
            effect={effect}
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

function EffectRow({
  effect,
  index,
  onChange,
  onRemove,
}: {
  effect: Effect;
  index: number;
  onChange: (effect: Effect, key?: string) => void;
  onRemove: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const name = t`Efecto ${index + 1}`;
  const key = `effect:${index}`;
  const kinds = EFFECT_KINDS.map((id) => ({ id, label: i18n._(EFFECT_LABELS[id]) }));

  return (
    <li className="paint-row effect-row" data-hidden={effect.visible ? undefined : ''}>
      <DialogTrigger>
        <Button className="icon-button" aria-label={t`Editar ${name}`}>
          <SlidersHorizontal aria-hidden="true" />
        </Button>
        <Popover className="paint-popover" placement="left top" offset={8}>
          <WindowHeader title={name} />
          <Dialog className="paint-popover__dialog" aria-label={name}>
            <EffectEditor
              effect={effect}
              onChange={(next, part) => onChange(next, `${key}:${part}`)}
            />
          </Dialog>
        </Popover>
      </DialogTrigger>
      <Select
        label={t`Tipo de ${name}`}
        hideLabel
        options={kinds}
        value={effect.type}
        onChange={(kind) => onChange(convertEffect(effect, kind))}
      />
      <Button
        className="icon-button"
        aria-label={effect.visible ? t`Ocultar ${name}` : t`Mostrar ${name}`}
        onPress={() => onChange({ ...effect, visible: !effect.visible })}
      >
        {effect.visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
      </Button>
      <Button className="icon-button" aria-label={t`Quitar ${name}`} onPress={onRemove}>
        <Minus aria-hidden="true" />
      </Button>
    </li>
  );
}

function EffectEditor({
  effect,
  onChange,
}: {
  effect: Effect;
  onChange: (effect: Effect, part: string) => void;
}) {
  const { t } = useLingui();
  const blur = (
    <NumberField
      label={t`Desenfoque`}
      prefix={<CircleDashed aria-hidden="true" />}
      value={effect.radius}
      mixedLabel=""
      minValue={0}
      onChange={(radius) => onChange({ ...effect, radius }, 'radius')}
    />
  );
  if (!('offset' in effect)) return <div className="effect-editor">{blur}</div>;
  // Un parámetro no queda acotado dentro de las funciones: se copia ya como sombra.
  const shadow = effect;
  return (
    <div className="effect-editor">
      <div className="effect-editor__grid">
        <NumberField
          label={t`Desplazamiento X`}
          prefix="X"
          value={shadow.offset.x}
          mixedLabel=""
          onChange={(x) => onChange({ ...shadow, offset: { ...shadow.offset, x } }, 'x')}
        />
        <NumberField
          label={t`Desplazamiento Y`}
          prefix="Y"
          value={shadow.offset.y}
          mixedLabel=""
          onChange={(y) => onChange({ ...shadow, offset: { ...shadow.offset, y } }, 'y')}
        />
        {blur}
        <NumberField
          label={t`Propagación`}
          prefix={<Expand aria-hidden="true" />}
          value={shadow.spread}
          mixedLabel=""
          onChange={(spread) => onChange({ ...shadow, spread }, 'spread')}
        />
      </div>
      <ColorEditor
        value={{ ...shadow.color }}
        onChange={(color) => onChange({ ...shadow, color }, 'color')}
      />
    </div>
  );
}
