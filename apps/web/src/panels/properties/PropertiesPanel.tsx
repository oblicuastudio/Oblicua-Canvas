import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  type AlignEdge,
  alignNodes,
  type Command,
  canAlign,
  canDistribute,
  distributeNodes,
  type Gesture,
  invert,
  type Matrix,
  ModelError,
  multiply,
  type NodeId,
  type Session,
  scaling,
  stylesInRange,
  transformNodes,
  translation,
  updateNodes,
} from '@oblicua-canvas/core';
import {
  type BlendMode,
  type CornerRadius,
  type Effect,
  isFrameLike,
  type NodeProps,
  type Paint,
} from '@oblicua-canvas/format';
import { EmptyState, Select, Button as UiButton } from '@oblicua-canvas/ui';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Grid2x2,
  type LucideIcon,
  RotateCw,
  Scan,
  SlidersHorizontal,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Checkbox, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { useViewStore } from '../../canvas/view-store';
import { usePanelTextEditing, usePanelVersion, useSelection } from '../../document';
import { rotateEach, tidyNodes } from '../../interaction/commands';
import { frameAngle, type SelectionFrame, selectionFrame } from '../../interaction/frame';
import { useTextEditStore } from '../../text/edit-store';
import { useToolStore } from '../../tools';
import { BooleanSection } from './BooleanSection';
import { ColorEditor } from './ColorEditor';
import { ComponentSection } from './ComponentSection';
import { EffectsSection } from './EffectsSection';
import { ExportSection } from './ExportSection';
import { FramePresets } from './FramePresets';
import { GuidesSection } from './GuidesSection';
import { IconChoice, StrokeIcon } from './IconChoice';
import { AutoLayoutSection, ConstraintsSection, ResizingSection } from './LayoutSections';
import { LocalStyles } from './LocalStyles';
import { ModeControls } from './ModeControls';
import { NumberField } from './NumberField';
import { PaintList } from './PaintList';
import { TextSection } from './TextSection';
import { Bindable } from './VariablePicker';
import { commonValue, MIXED, type Mixed, toHex } from './values';
import { WindowHeader } from './WindowHeader';

/** Ejecuta un comando si no hay un gesto en curso; los errores del modelo se ignoran. */
function run<A>(session: Session, command: Command<A, unknown>, args: A): void {
  if (session.gestureActive) return;
  try {
    session.execute(command, args);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
  }
}

/** Relleno común de los caracteres de un rango (o "Mixto"). */
function fillsOfRange(styles: readonly { fills: readonly Paint[] }[]): Mixed<Paint[]> {
  const [first, ...rest] = styles;
  if (!first) return [];
  return rest.every((style) => JSON.stringify(style.fills) === JSON.stringify(first.fills))
    ? [...first.fills]
    : MIXED;
}

/** Valor para un campo numérico: `null` si es mixto o no existe. */
const numeric = (value: Mixed<number> | undefined): number | null =>
  typeof value === 'number' ? value : null;

/**
 * Panel de propiedades de la selección: alinear, transformación, capa, radios, rellenos y
 * trazos. Con varios nodos muestra lo que comparten ("Mixto" donde difieren) y editar
 * aplica a todos. Sin selección, el fondo de la página.
 */
export function PropertiesPanel({ session }: { session: Session }) {
  const { t } = useLingui();
  usePanelVersion(session);
  const selection = useSelection(session);
  const tool = useToolStore((state) => state.active);
  const doc = session.doc;
  const ids = selection.filter((id) => doc.has(id));

  const editing = usePanelTextEditing(session);
  const applyTextStyle = useTextEditStore((state) => state.applyStyle);

  // Con la herramienta Marco, el panel ofrece tamaños predefinidos (como en Figma).
  if (tool === 'frame' && !session.readOnly) return <FramePresets session={session} />;
  if (ids.length === 0) return <PageProperties session={session} />;

  const update = (props: Record<string, unknown>, mergeKey?: string) =>
    run(session, updateNodes, { ids, props, ...(mergeKey ? { mergeKey } : {}) });
  const value = <T,>(read: (node: NodeProps) => T | undefined) => commonValue(doc, ids, read);
  // Editando un texto con algo seleccionado, el relleno es el de esos caracteres.
  const editedNode =
    editing && ids.length === 1 && ids[0] === editing.id ? doc.get(editing.id) : undefined;
  const rangeFills =
    editedNode?.type === 'text' && editing && editing.end > editing.start
      ? fillsOfRange(stylesInRange(editedNode, editing.start, editing.end))
      : undefined;
  const fills = rangeFills ?? value((node) => ('fills' in node ? node.fills : undefined));
  const strokes = value((node) =>
    'strokes' in node && node.type !== 'text' ? node.strokes : undefined,
  );
  const effects = value((node) => ('effects' in node ? node.effects : undefined));
  const opacity = value((node) => ('opacity' in node ? Math.round(node.opacity * 100) : undefined));
  const blend = value((node) => ('blendMode' in node ? node.blendMode : undefined));
  const types = new Set(ids.map((id) => doc.typeOf(id)));

  return (
    <div className="properties">
      <AlignBar session={session} ids={ids} />
      <TransformSection session={session} ids={ids} />
      <ResizingSection session={session} ids={ids} />
      <ConstraintsSection session={session} ids={ids} />
      <AutoLayoutSection session={session} ids={ids} />

      <section className="prop-section" aria-label={t`Capa`}>
        <h3 className="prop-section__title">{t`Capa`}</h3>
        <div className="prop-grid">
          <Bindable
            session={session}
            ids={ids}
            bindKey="opacity"
            type="number"
            label={t`Vincular a una variable: Opacidad de la capa`}
            field={
              <NumberField
                label={t`Opacidad de la capa`}
                prefix="%"
                value={numeric(opacity)}
                mixedLabel={t`Mixto`}
                minValue={0}
                maxValue={100}
                onChange={(next) => update({ opacity: next / 100 }, 'opacity')}
              />
            }
          />
          <BlendSelect
            value={blend}
            onChange={(mode) => update({ blendMode: mode })}
            withPassThrough={[...types].every(
              (type) => type === 'group' || type === 'boolean' || isFrameLike(type),
            )}
          />
        </div>
        {[...types].every((type) => isFrameLike(type)) ? (
          <Checkbox
            className="checkbox"
            isSelected={
              value((node) => ('clipsContent' in node ? node.clipsContent : undefined)) === true
            }
            onChange={(clipsContent) => update({ clipsContent })}
          >
            <span className="checkbox__box" aria-hidden="true" />
            {t`Recortar el contenido`}
          </Checkbox>
        ) : null}
        {[...types].every((type) => isFrameLike(type)) ? (
          <ModeControls session={session} ids={ids} />
        ) : null}
        <MaskControls
          isMask={value((node) => ('isMask' in node ? node.isMask : undefined))}
          maskType={value((node) => ('maskType' in node ? node.maskType : undefined))}
          onChange={update}
        />
      </section>

      <ComponentSection session={session} ids={ids} />
      <BooleanSection session={session} ids={ids} />

      <RadiusSection session={session} ids={ids} />
      <TextSection session={session} ids={ids} />

      {fills !== undefined ? (
        <PaintList
          title={t`Relleno`}
          paints={fills}
          {...(rangeFills === undefined
            ? { tokens: { session, ids, bindKey: 'fills' as const, kind: 'fill' as const } }
            : {})}
          onChange={(paints: Paint[], key) => {
            if (rangeFills !== undefined && applyTextStyle) {
              void applyTextStyle({ fills: paints });
              return;
            }
            update({ fills: paints }, key ? `fills:${key}` : undefined);
          }}
        />
      ) : null}
      {strokes !== undefined ? (
        <>
          <PaintList
            title={t`Trazo`}
            paints={strokes}
            tokens={{ session, ids, bindKey: 'strokes', kind: 'stroke' }}
            newColor={{ r: 0, g: 0, b: 0, a: 1 }}
            onChange={(paints: Paint[], key) =>
              update({ strokes: paints }, key ? `strokes:${key}` : undefined)
            }
          />
          {strokes === MIXED || strokes.length > 0 ? (
            <StrokeSection session={session} ids={ids} />
          ) : null}
        </>
      ) : null}
      {effects !== undefined ? (
        <EffectsSection
          effects={effects}
          tokens={{ session, ids }}
          onChange={(next: Effect[], key) =>
            update({ effects: next }, key ? `effects:${key}` : undefined)
          }
        />
      ) : null}
      {[...types].every((type) => isFrameLike(type)) ? (
        <GuidesSection session={session} ids={ids} />
      ) : null}
      <ExportSection session={session} ids={ids} />
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────

function PageProperties({ session }: { session: Session }) {
  const { t } = useLingui();
  const page = session.doc.get(session.currentPage);
  if (page?.type !== 'page') return null;
  const background = { ...page.background };
  return (
    <div className="properties">
      <section className="prop-section" aria-label={t`Página`}>
        <h3 className="prop-section__title">{t`Página`}</h3>
        <DialogTrigger>
          <Button
            className="paint-row__swatch"
            aria-label={t`${toHex(background)}, color de fondo de la página`}
          >
            <span
              className="paint-row__chip"
              style={{
                background: `rgb(${background.r * 255} ${background.g * 255} ${background.b * 255})`,
              }}
            />
            <span className="paint-row__label">{toHex(background)}</span>
          </Button>
          <Popover className="paint-popover" placement="left top" offset={8}>
            <WindowHeader title={t`Fondo de la página`} />
            <Dialog className="paint-popover__dialog" aria-label={t`Color de fondo de la página`}>
              <ColorEditor
                value={background}
                onChange={(color) =>
                  run(session, updateNodes, {
                    ids: [page.id],
                    props: { background: color },
                    mergeKey: 'page-background',
                  })
                }
              />
            </Dialog>
          </Popover>
        </DialogTrigger>
        <ModeControls session={session} ids={[page.id]} />
        <UiButton
          variant="secondary"
          className="variables__open"
          onPress={() => useViewStore.getState().setVariablesOpen(true)}
        >
          {t`Variables locales`}
        </UiButton>
      </section>
      <LocalStyles session={session} />
      <EmptyState
        icon={<SlidersHorizontal />}
        title={t`Nada seleccionado`}
        description={t`Selecciona una capa para ver y editar sus propiedades.`}
      />
    </div>
  );
}

// ── Alinear ───────────────────────────────────────────────────────────────────

const ALIGN_BUTTONS: { edge: AlignEdge; label: MessageDescriptor; Icon: LucideIcon }[] = [
  { edge: 'left', label: msg`Alinear a la izquierda`, Icon: AlignStartVertical },
  { edge: 'center', label: msg`Centrar en horizontal`, Icon: AlignCenterVertical },
  { edge: 'right', label: msg`Alinear a la derecha`, Icon: AlignEndVertical },
  { edge: 'top', label: msg`Alinear arriba`, Icon: AlignStartHorizontal },
  { edge: 'middle', label: msg`Centrar en vertical`, Icon: AlignCenterHorizontal },
  { edge: 'bottom', label: msg`Alinear abajo`, Icon: AlignEndHorizontal },
];

function AlignBar({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  // Lo que no haría nada se ve apagado: una capa sola en la página, o las de un auto-layout.
  const canMove = canAlign(session.doc, ids);
  const canSpread = canDistribute(session.doc, ids);
  return (
    <div className="align-bar" role="toolbar" aria-label={t`Alinear y distribuir`}>
      {ALIGN_BUTTONS.map(({ edge, label, Icon }) => (
        <Button
          key={edge}
          className="icon-button"
          aria-label={i18n._(label)}
          isDisabled={!canMove}
          onPress={() => run(session, alignNodes, { ids, edge })}
        >
          <Icon aria-hidden="true" />
        </Button>
      ))}
      <Button
        className="icon-button"
        aria-label={t`Distribuir en horizontal`}
        isDisabled={!canSpread}
        onPress={() => run(session, distributeNodes, { ids, axis: 'x' })}
      >
        <AlignHorizontalDistributeCenter aria-hidden="true" />
      </Button>
      <Button
        className="icon-button"
        aria-label={t`Distribuir en vertical`}
        isDisabled={!canSpread}
        onPress={() => run(session, distributeNodes, { ids, axis: 'y' })}
      >
        <AlignVerticalDistributeCenter aria-hidden="true" />
      </Button>
      <Button
        className="icon-button"
        aria-label={t`Ordenar en fila, columna o grilla`}
        isDisabled={ids.length < 2 || !canMove}
        onPress={() => run(session, tidyNodes, { ids })}
      >
        <Grid2x2 aria-hidden="true" />
      </Button>
    </div>
  );
}

// ── Transformación ────────────────────────────────────────────────────────────

/** Arrastrar una etiqueta es un gesto: el documento vuelve a su estado inicial en cada paso. */
function useScrub<A>(session: Session, command: Command<A, unknown>) {
  const gesture = useRef<Gesture<A> | undefined>(undefined);
  return {
    start: () => {
      if (!session.gestureActive) gesture.current = session.beginGesture(command);
    },
    update: (args: A) => gesture.current?.update(args),
    end: () => {
      gesture.current?.commit();
      gesture.current = undefined;
    },
  };
}

function TransformSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const frame = selectionFrame(session.doc, ids);
  // El marco del momento en que empieza el arrastre: cada paso se calcula desde ahí.
  const startFrame = useRef<SelectionFrame | undefined>(undefined);
  const transform = useScrub(session, transformNodes);
  const rotate = useScrub(session, rotateEach);
  if (!frame) return null;

  const single = ids.length === 1;
  const x = round(frame.toPage[4]);
  const y = round(frame.toPage[5]);
  const angle = single
    ? round((frameAngle(frame) * 180) / Math.PI)
    : commonValue(session.doc, ids, (node) =>
        'transform' in node
          ? round((Math.atan2(node.transform[1], node.transform[0]) * 180) / Math.PI)
          : undefined,
      );

  const moveTo = (base: SelectionFrame, axis: 'x' | 'y', next: number): Matrix =>
    axis === 'x' ? translation(next - base.toPage[4], 0) : translation(0, next - base.toPage[5]);
  const sizeTo = (base: SelectionFrame, axis: 'w' | 'h', next: number): Matrix => {
    const current = axis === 'w' ? base.width : base.height;
    if (current <= 0) return [1, 0, 0, 1, 0, 0];
    const factor = Math.max(0, next) / current;
    const inFrame = axis === 'w' ? scaling(factor, 1) : scaling(1, factor);
    const back = invert(base.toPage) ?? [1, 0, 0, 1, 0, 0];
    return multiply(base.toPage, multiply(inFrame, back));
  };
  const field = (
    key: 'x' | 'y' | 'w' | 'h',
    label: string,
    value: number,
    matrix: (base: SelectionFrame, next: number) => Matrix,
    min?: number,
  ) => (
    <NumberField
      label={label}
      prefix={key.toUpperCase()}
      value={value}
      mixedLabel={t`Mixto`}
      {...(min !== undefined ? { minValue: min } : {})}
      onChange={(next) => run(session, transformNodes, { ids, matrix: matrix(frame, next) })}
      onScrubStart={() => {
        startFrame.current = frame;
        transform.start();
      }}
      onScrub={(next) =>
        transform.update({ ids, matrix: matrix(startFrame.current ?? frame, next) })
      }
      onScrubEnd={transform.end}
    />
  );

  return (
    <section className="prop-section" aria-label={t`Transformación`}>
      <h3 className="prop-section__title">{t`Transformación`}</h3>
      <div className="prop-grid">
        {field('x', t`Posición X`, x, (base, next) => moveTo(base, 'x', next))}
        {field('y', t`Posición Y`, y, (base, next) => moveTo(base, 'y', next))}
        {field('w', t`Ancho`, round(frame.width), (base, next) => sizeTo(base, 'w', next), 0)}
        {field('h', t`Alto`, round(frame.height), (base, next) => sizeTo(base, 'h', next), 0)}
        <NumberField
          label={t`Rotación`}
          prefix={<RotateCw aria-hidden="true" />}
          value={numeric(angle)}
          mixedLabel={t`Mixto`}
          onChange={(next) => run(session, rotateEach, { ids, angle: (next * Math.PI) / 180 })}
          onScrubStart={rotate.start}
          onScrub={(next) => rotate.update({ ids, angle: (next * Math.PI) / 180 })}
          onScrubEnd={rotate.end}
        />
      </div>
    </section>
  );
}

const round = (value: number) => Math.round(value * 100) / 100;

// ── Radios ────────────────────────────────────────────────────────────────────

function RadiusSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const [independent, setIndependent] = useState(false);
  const radius = commonValue(session.doc, ids, (node) =>
    'cornerRadius' in node ? (node.cornerRadius as CornerRadius) : undefined,
  );
  if (radius === undefined) return null;
  const perCorner = radius !== MIXED && typeof radius !== 'number';
  const uniform =
    radius === MIXED
      ? null
      : typeof radius === 'number'
        ? radius
        : radius.every((r) => r === radius[0])
          ? radius[0]
          : null;
  const corners: [number, number, number, number] =
    radius === MIXED
      ? [0, 0, 0, 0]
      : typeof radius === 'number'
        ? [radius, radius, radius, radius]
        : [...radius];
  // Polígonos y estrellas tienen un solo radio.
  const canSplit = ids.every((id) => {
    const type = session.doc.typeOf(id);
    return type === 'rectangle' || isFrameLike(type);
  });
  const showCorners = canSplit && (independent || (perCorner && uniform === null));
  const set = (value: CornerRadius) =>
    run(session, updateNodes, { ids, props: { cornerRadius: value }, mergeKey: 'radius' });
  const cornerLabels = [
    t`Radio arriba a la izquierda`,
    t`Radio arriba a la derecha`,
    t`Radio abajo a la derecha`,
    t`Radio abajo a la izquierda`,
  ];

  return (
    <section className="prop-section" aria-label={t`Radios`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Radios`}</h3>
        {canSplit ? (
          <Button
            className="icon-button"
            aria-label={t`Radios independientes`}
            aria-pressed={showCorners}
            onPress={() => setIndependent(!showCorners)}
          >
            <Scan aria-hidden="true" />
          </Button>
        ) : null}
      </header>
      {showCorners ? (
        <div className="prop-grid prop-grid--four">
          {corners.map((value, i) => (
            <NumberField
              // biome-ignore lint/suspicious/noArrayIndexKey: las cuatro esquinas son fijas.
              key={i}
              label={cornerLabels[i] as string}
              value={value}
              mixedLabel={t`Mixto`}
              minValue={0}
              onChange={(next) => {
                const copy = [...corners] as [number, number, number, number];
                copy[i] = next;
                set(copy);
              }}
            />
          ))}
        </div>
      ) : (
        <Bindable
          session={session}
          ids={ids}
          bindKey="cornerRadius"
          type="number"
          label={t`Vincular a una variable: Radio de las esquinas`}
          field={
            <NumberField
              label={t`Radio de las esquinas`}
              prefix="R"
              value={uniform}
              mixedLabel={t`Mixto`}
              minValue={0}
              onChange={(next) => set(next)}
            />
          }
        />
      )}
    </section>
  );
}

// ── Trazo ─────────────────────────────────────────────────────────────────────

function StrokeSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const value = <T,>(read: (node: NodeProps) => T | undefined) =>
    commonValue(session.doc, ids, read);
  const update = (props: Record<string, unknown>, mergeKey?: string) =>
    run(session, updateNodes, { ids, props, ...(mergeKey ? { mergeKey } : {}) });
  const weight = value((node) => ('strokeWeight' in node ? node.strokeWeight : undefined));
  const align = value((node) => ('strokeAlign' in node ? node.strokeAlign : undefined));
  const cap = value((node) => ('strokeCap' in node ? node.strokeCap : undefined));
  const join = value((node) => ('strokeJoin' in node ? node.strokeJoin : undefined));
  const dashes = value((node) =>
    'strokeDashes' in node ? node.strokeDashes.join(' ') : undefined,
  );

  return (
    <div className="prop-section prop-section--nested">
      <div className="prop-grid">
        <Bindable
          session={session}
          ids={ids}
          bindKey="strokeWeight"
          type="number"
          label={t`Vincular a una variable: Grosor del trazo`}
          field={
            <NumberField
              label={t`Grosor del trazo`}
              prefix="↔"
              value={numeric(weight)}
              mixedLabel={t`Mixto`}
              minValue={0}
              onChange={(next) => update({ strokeWeight: next }, 'stroke-weight')}
            />
          }
        />
        <IconChoice
          label={t`Alineación del trazo`}
          options={[
            { id: 'inside', label: t`Adentro`, icon: <StrokeIcon kind="inside" /> },
            { id: 'center', label: t`Centro`, icon: <StrokeIcon kind="center" /> },
            { id: 'outside', label: t`Afuera`, icon: <StrokeIcon kind="outside" /> },
          ]}
          value={align === MIXED ? undefined : (align ?? 'center')}
          onChange={(next) => update({ strokeAlign: next })}
        />
        <IconChoice
          label={t`Extremos del trazo`}
          options={[
            { id: 'none', label: t`Sin extremo`, icon: <StrokeIcon kind="cap-none" /> },
            { id: 'round', label: t`Extremo redondo`, icon: <StrokeIcon kind="cap-round" /> },
            { id: 'square', label: t`Extremo cuadrado`, icon: <StrokeIcon kind="cap-square" /> },
          ]}
          value={cap === MIXED ? undefined : (cap ?? 'none')}
          onChange={(next) => update({ strokeCap: next })}
        />
        <IconChoice
          label={t`Uniones del trazo`}
          options={[
            { id: 'miter', label: t`Unión en punta`, icon: <StrokeIcon kind="join-miter" /> },
            { id: 'round', label: t`Unión redonda`, icon: <StrokeIcon kind="join-round" /> },
            { id: 'bevel', label: t`Unión biselada`, icon: <StrokeIcon kind="join-bevel" /> },
          ]}
          value={join === MIXED ? undefined : (join ?? 'miter')}
          onChange={(next) => update({ strokeJoin: next })}
        />
      </div>
      <DashesInput
        value={dashes === MIXED ? null : (dashes ?? '')}
        onChange={(list) => update({ strokeDashes: list })}
      />
    </div>
  );
}

/** Guiones como números separados por espacios ("4 2"); vacío es un trazo continuo. */
function DashesInput({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (dashes: number[]) => void;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    const list = draft
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0);
    setDraft(undefined);
    onChange(list);
  };
  return (
    <label className="text-field">
      <span className="text-field__label">{t`Guiones`}</span>
      <input
        className="text-field__input"
        value={draft ?? value ?? ''}
        placeholder={value === null ? t`Mixto` : t`Continuo`}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
        onBlur={commit}
      />
    </label>
  );
}

// ── Modos de fusión ───────────────────────────────────────────────────────────

const BLEND_MODES: { id: BlendMode; label: MessageDescriptor }[] = [
  { id: 'pass-through', label: msg`Paso directo` },
  { id: 'normal', label: msg`Normal` },
  { id: 'darken', label: msg`Oscurecer` },
  { id: 'multiply', label: msg`Multiplicar` },
  { id: 'color-burn', label: msg`Subexponer color` },
  { id: 'lighten', label: msg`Aclarar` },
  { id: 'screen', label: msg`Trama` },
  { id: 'color-dodge', label: msg`Sobreexponer color` },
  { id: 'overlay', label: msg`Superponer` },
  { id: 'soft-light', label: msg`Luz suave` },
  { id: 'hard-light', label: msg`Luz fuerte` },
  { id: 'difference', label: msg`Diferencia` },
  { id: 'exclusion', label: msg`Exclusión` },
  { id: 'hue', label: msg`Tono` },
  { id: 'saturation', label: msg`Saturación` },
  { id: 'color', label: msg`Color` },
  { id: 'luminosity', label: msg`Luminosidad` },
];

function BlendSelect({
  value,
  onChange,
  withPassThrough,
}: {
  value: Mixed<BlendMode> | undefined;
  onChange: (mode: BlendMode) => void;
  withPassThrough: boolean;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const modes = BLEND_MODES.filter((mode) => withPassThrough || mode.id !== 'pass-through').map(
    (mode) => ({ id: mode.id as BlendMode | 'mixed', label: i18n._(mode.label) }),
  );
  const options = value === MIXED ? [{ id: 'mixed' as const, label: t`Mixto` }, ...modes] : modes;
  return (
    <Select
      label={t`Modo de fusión`}
      hideLabel
      options={options}
      value={value === MIXED || value === undefined ? 'mixed' : value}
      onChange={(next) => {
        if (next !== 'mixed') onChange(next);
      }}
    />
  );
}

// ── Máscara ───────────────────────────────────────────────────────────────────

type MaskType = 'alpha' | 'vector' | 'luminance';

/** "Usar como máscara" y, si lo es, cómo recorta (como Figma). */
function MaskControls({
  isMask,
  maskType,
  onChange,
}: {
  isMask: Mixed<boolean> | undefined;
  maskType: Mixed<MaskType> | undefined;
  onChange: (props: Record<string, unknown>) => void;
}) {
  const { t } = useLingui();
  if (isMask === undefined) return null;
  const types: { id: MaskType | 'mixed'; label: string }[] = [
    ...(maskType === MIXED ? [{ id: 'mixed' as const, label: t`Mixto` }] : []),
    { id: 'alpha', label: t`Alfa` },
    { id: 'vector', label: t`Forma` },
    { id: 'luminance', label: t`Luminancia` },
  ];
  return (
    <>
      <Checkbox
        className="checkbox"
        isSelected={isMask === true}
        isIndeterminate={isMask === MIXED}
        onChange={(next) => onChange({ isMask: next })}
      >
        <span className="checkbox__box" aria-hidden="true" />
        {t`Usar como máscara`}
      </Checkbox>
      {isMask === true ? (
        <Select
          label={t`Tipo de máscara`}
          options={types}
          value={maskType === MIXED || maskType === undefined ? 'mixed' : maskType}
          onChange={(next) => {
            if (next !== 'mixed') onChange({ maskType: next });
          }}
        />
      ) : null}
    </>
  );
}
