import { useLingui } from '@lingui/react/macro';
import { defaultGuide, type NodeId, type Session, updateNodes } from '@oblicua-canvas/core';
import type { LayoutGuide } from '@oblicua-canvas/format';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Columns3,
  Eye,
  EyeOff,
  Grid3x3,
  Minus,
  Plus,
  Rows3,
  SlidersHorizontal,
  StretchHorizontal,
  StretchVertical,
} from 'lucide-react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { useViewStore } from '../../canvas/view-store';
import { ColorEditor } from './ColorEditor';
import { IconChoice } from './IconChoice';
import { NumberField } from './NumberField';
import { runCommand } from './run-command';
import { commonValue, MIXED } from './values';
import { WindowHeader } from './WindowHeader';

type BandGuide = Extract<LayoutGuide, { type: 'columns' | 'rows' }>;
type GuideType = LayoutGuide['type'];

/** Cambia el tipo de una guía conservando lo que se puede: color, cantidad y espacios. */
export function convertGuide(guide: LayoutGuide, type: GuideType, width: number): LayoutGuide {
  if (guide.type === type) return guide;
  const { visible, color } = guide;
  if (type === 'grid') return { type, visible, color, size: 8 };
  if (guide.type === 'grid') return { ...defaultGuide(width), type, visible, color };
  return { ...guide, type };
}

/**
 * Guías de los marcos (ADR 0092), como en Figma: columnas, filas y cuadrícula. El "+" arranca con
 * las columnas que van con el ancho del marco.
 */
export function GuidesSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const shown = useViewStore((state) => state.layoutGuides);
  const value = commonValue(session.doc, ids, (node) =>
    'layoutGuides' in node ? (node.layoutGuides ?? []) : [],
  );
  const mixed = value === MIXED;
  const list: readonly LayoutGuide[] = mixed || value === undefined ? [] : value;
  const first = ids[0] === undefined ? undefined : session.doc.get(ids[0]);
  const width = first && 'size' in first ? first.size.width : 0;

  const change = (guides: readonly LayoutGuide[], key?: string) =>
    runCommand(session, updateNodes, {
      ids,
      props: { layoutGuides: guides.length > 0 ? [...guides] : undefined },
      ...(key ? { mergeKey: key } : {}),
    });
  const add = () => {
    // Con las guías ocultas, agregar una parecería no hacer nada.
    if (!shown) useViewStore.getState().toggleLayoutGuides();
    const columns = defaultGuide(width);
    const { visible, color } = columns;
    const hasColumns = list.some((guide) => guide.type === 'columns');
    change([...list, hasColumns ? { type: 'grid', visible, color, size: 8 } : columns]);
  };

  return (
    <section className="prop-section" aria-label={t`Guías`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Guías`}</h3>
        <span className="prop-section__actions">
          {list.length > 0 ? (
            <Button
              className="icon-button"
              aria-label={shown ? t`Ocultar todas las guías` : t`Mostrar las guías`}
              onPress={() => useViewStore.getState().toggleLayoutGuides()}
            >
              {shown ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
            </Button>
          ) : null}
          <Button className="icon-button" aria-label={t`Agregar una guía`} onPress={add}>
            <Plus aria-hidden="true" />
          </Button>
        </span>
      </header>
      {mixed ? (
        <p className="prop-section__note">{t`Distintas en cada marco. Agrega una para reemplazarlas.`}</p>
      ) : null}
      <ul className="paint-list" data-dimmed={shown ? undefined : ''}>
        {list.map((guide, index) => (
          <GuideRow
            // biome-ignore lint/suspicious/noArrayIndexKey: las guías no tienen id propio.
            key={index}
            guide={guide}
            index={index}
            width={width}
            onChange={(next, part) => {
              const copy = [...list];
              copy[index] = next;
              change(copy, part ? `guide:${index}:${part}` : undefined);
            }}
            onRemove={() => change(list.filter((_, i) => i !== index))}
          />
        ))}
      </ul>
    </section>
  );
}

function GuideRow({
  guide,
  index,
  width,
  onChange,
  onRemove,
}: {
  guide: LayoutGuide;
  index: number;
  width: number;
  onChange: (guide: LayoutGuide, part?: string) => void;
  onRemove: () => void;
}) {
  const { t } = useLingui();
  const name = t`Guía ${index + 1}`;
  return (
    <li className="paint-row guide-row" data-hidden={guide.visible ? undefined : ''}>
      <DialogTrigger>
        <Button className="icon-button" aria-label={t`Editar ${name}`}>
          <SlidersHorizontal aria-hidden="true" />
        </Button>
        <Popover className="paint-popover" placement="left top" offset={8}>
          <WindowHeader title={name} />
          <Dialog className="paint-popover__dialog" aria-label={name}>
            <GuideEditor guide={guide} onChange={onChange} />
          </Dialog>
        </Popover>
      </DialogTrigger>
      <IconChoice<GuideType>
        label={t`Tipo de ${name}`}
        value={guide.type}
        options={[
          { id: 'columns', label: t`Columnas`, icon: <Columns3 aria-hidden="true" /> },
          { id: 'rows', label: t`Filas`, icon: <Rows3 aria-hidden="true" /> },
          { id: 'grid', label: t`Cuadrícula`, icon: <Grid3x3 aria-hidden="true" /> },
        ]}
        onChange={(type) => onChange(convertGuide(guide, type, width))}
      />
      {guide.type === 'grid' ? (
        <NumberField
          label={t`Tamaño de ${name}`}
          value={guide.size}
          mixedLabel=""
          minValue={1}
          onChange={(size) => onChange({ ...guide, size }, 'size')}
        />
      ) : (
        <NumberField
          label={t`Cantidad de ${name}`}
          value={guide.count}
          mixedLabel=""
          minValue={1}
          maxValue={100}
          onChange={(count) => onChange({ ...guide, count: Math.round(count) }, 'count')}
        />
      )}
      <Button
        className="icon-button"
        aria-label={guide.visible ? t`Ocultar ${name}` : t`Mostrar ${name}`}
        onPress={() => onChange({ ...guide, visible: !guide.visible })}
      >
        {guide.visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
      </Button>
      <Button className="icon-button" aria-label={t`Quitar ${name}`} onPress={onRemove}>
        <Minus aria-hidden="true" />
      </Button>
    </li>
  );
}

function GuideEditor({
  guide,
  onChange,
}: {
  guide: LayoutGuide;
  onChange: (guide: LayoutGuide, part?: string) => void;
}) {
  return (
    <div className="effect-editor">
      {guide.type === 'grid' ? null : <BandFields guide={guide} onChange={onChange} />}
      <ColorEditor
        value={{ ...guide.color }}
        onChange={(color) => onChange({ ...guide, color }, 'color')}
      />
    </div>
  );
}

function BandFields({
  guide,
  onChange,
}: {
  guide: BandGuide;
  onChange: (guide: LayoutGuide, part?: string) => void;
}) {
  const { t } = useLingui();
  const columns = guide.type === 'columns';
  const { alignment } = guide;
  const [Stretch, Start, Center, End] = columns
    ? [StretchVertical, AlignStartVertical, AlignCenterVertical, AlignEndVertical]
    : [StretchHorizontal, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal];
  const number = (key: 'size' | 'gutter' | 'margin', label: string) => (
    <div className="guide-editor__field">
      <span aria-hidden="true">{label}</span>
      <NumberField
        label={label}
        value={guide[key]}
        mixedLabel=""
        minValue={key === 'size' ? 1 : 0}
        onChange={(next) => onChange({ ...guide, [key]: next }, key)}
      />
    </div>
  );
  return (
    <>
      <IconChoice<BandGuide['alignment']>
        label={t`Ubicación`}
        value={alignment}
        options={[
          { id: 'stretch', label: t`Repartidas`, icon: <Stretch aria-hidden="true" /> },
          {
            id: 'start',
            label: columns ? t`Desde la izquierda` : t`Desde arriba`,
            icon: <Start aria-hidden="true" />,
          },
          { id: 'center', label: t`Al centro`, icon: <Center aria-hidden="true" /> },
          {
            id: 'end',
            label: columns ? t`Desde la derecha` : t`Desde abajo`,
            icon: <End aria-hidden="true" />,
          },
        ]}
        onChange={(next) => onChange({ ...guide, alignment: next })}
      />
      <div className="guide-editor__fields">
        {alignment === 'stretch' ? null : number('size', columns ? t`Ancho` : t`Alto`)}
        {number('gutter', t`Espacio`)}
        {alignment === 'center' ? null : number('margin', t`Margen`)}
      </div>
    </>
  );
}
