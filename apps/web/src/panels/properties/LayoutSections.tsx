import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { type NodeId, type Session, updateNodes } from '@oblicua-canvas/core';
import {
  type AutoLayout,
  type Constraints,
  type GridPlacement,
  type GridTrack,
  isFrameLike,
  type LayoutChild,
} from '@oblicua-canvas/format';
import { Select } from '@oblicua-canvas/ui';
import {
  ArrowDown,
  ArrowRight,
  Columns3,
  FoldHorizontal,
  FoldVertical,
  Grid3x3,
  type LucideIcon,
  Maximize,
  Minus,
  Plus,
  Rows3,
  RulerDimensionLine,
  SeparatorHorizontal,
  SeparatorVertical,
  UnfoldHorizontal,
  UnfoldVertical,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import {
  addLayoutToFrames,
  type PatchLayoutArgs,
  patchLayout,
  setResizing,
} from '../../interaction/commands';
import type { SpacingField } from '../../interaction/spacing';
import { usePanelStore } from '../panel-store';
import { IconChoice } from './IconChoice';
import { NumberField } from './NumberField';
import { runCommand } from './run-command';

// ── Lectura ───────────────────────────────────────────────────────────────────

type LayoutAxis = 'horizontal' | 'vertical';
type Sizing = 'fixed' | 'hug' | 'fill';

interface LayoutProps {
  layout?: AutoLayout;
  layoutChild?: LayoutChild;
  constraints?: Constraints;
}

const propsOf = (session: Session, id: NodeId): LayoutProps =>
  (session.doc.get(id) as LayoutProps | undefined) ?? {};

const textModeOf = (session: Session, id: NodeId) => {
  const node = session.doc.get(id);
  return node?.type === 'text' ? node.autoResize : undefined;
};

/** Auto-layout del contenedor de un nodo, si lo tiene. */
function parentLayoutOf(session: Session, id: NodeId): AutoLayout | undefined {
  const parent = session.doc.parentOf(id);
  return parent === undefined ? undefined : propsOf(session, parent).layout;
}

/** Valor que comparten todos (`null` si difieren). */
function common<T, V>(items: readonly T[], read: (item: T) => V | null | undefined): V | null {
  let found: V | null = null;
  for (const [i, item] of items.entries()) {
    const value = read(item);
    if (value === undefined || value === null) return null;
    if (i === 0) found = value;
    else if (JSON.stringify(found) !== JSON.stringify(value)) return null;
  }
  return found;
}

/** Pistas de una grilla como texto ("100, 1fr, auto"). */
const tracksText = (tracks: readonly GridTrack[]) => tracks.join(', ');

/** Texto a pistas: números, `auto` y `Nfr`. Si algo no se entiende, `undefined`. */
export function parseTracks(raw: string): GridTrack[] | undefined {
  const parts = raw.split(/[\s,;]+/).filter(Boolean);
  const tracks: GridTrack[] = [];
  for (const part of parts) {
    const token = part.replace(',', '.').toLowerCase();
    if (token === 'auto') tracks.push('auto');
    else if (/^\d+(\.\d+)?fr$/.test(token)) tracks.push(token);
    else if (/^\d+(\.\d+)?(px)?$/.test(token)) tracks.push(Number.parseFloat(token));
    else return undefined;
  }
  return tracks;
}

const MAX_TRACKS = 48;

/** Más o menos columnas (o filas): las que estaban conservan su medida. */
export function resizeTracks(
  tracks: readonly GridTrack[],
  count: number,
  added: GridTrack,
): GridTrack[] {
  const size = Math.min(MAX_TRACKS, Math.max(0, Math.round(count)));
  return Array.from({ length: size }, (_, i) => tracks[i] ?? added);
}

// ── Piezas ────────────────────────────────────────────────────────────────────

/** Lista desplegable que muestra "Mixto" cuando los nodos difieren. */
function ChoiceSelect<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const { t } = useLingui();
  const list: { id: T | 'mixed'; label: string }[] =
    value === null ? [{ id: 'mixed', label: t`Mixto` }, ...options] : options;
  return (
    <Select
      label={label}
      hideLabel
      options={list}
      value={value ?? 'mixed'}
      onChange={(next) => {
        if (next !== 'mixed') onChange(next);
      }}
    />
  );
}

const SIZING_ICONS: Record<LayoutAxis, Record<Sizing, LucideIcon>> = {
  horizontal: { fixed: RulerDimensionLine, hug: FoldHorizontal, fill: UnfoldHorizontal },
  vertical: { fixed: RulerDimensionLine, hug: FoldVertical, fill: UnfoldVertical },
};

/** Campo de texto que se confirma con Enter o al salir (pistas de la grilla). */
function TracksInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string | null;
  onCommit: (tracks: GridTrack[]) => void;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    setDraft(undefined);
    const tracks = parseTracks(draft);
    if (tracks) onCommit(tracks);
  };
  return (
    <label className="text-field">
      <span className="text-field__label">{label}</span>
      <input
        className="text-field__input"
        value={draft ?? value ?? ''}
        placeholder={value === null ? t`Mixto` : '100, 1fr, auto'}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          else if (event.key === 'Escape') setDraft(undefined);
        }}
        onBlur={commit}
      />
    </label>
  );
}

const ALIGN_STEPS = ['start', 'center', 'end'] as const;

/** Nombre de cada celda de la caja de alineación (fila, columna). */
const ALIGN_LABELS: MessageDescriptor[][] = [
  [msg`Arriba a la izquierda`, msg`Arriba al centro`, msg`Arriba a la derecha`],
  [msg`Centro a la izquierda`, msg`Centro`, msg`Centro a la derecha`],
  [msg`Abajo a la izquierda`, msg`Abajo al centro`, msg`Abajo a la derecha`],
];

/** Campo que muestra cada margen mientras no están los cuatro por separado. */
const SIDE_FIELDS: Partial<Record<SpacingField, string>> = {
  top: 'padding-y',
  bottom: 'padding-y',
  left: 'padding-x',
  right: 'padding-x',
};

// ── Auto-layout del marco ─────────────────────────────────────────────────────

/**
 * Sección "Auto-layout" de los marcos (como Figma): dirección, espacio, márgenes,
 * alineación y, en una grilla, sus columnas y filas. El "+" lo agrega y el "−" lo quita.
 */
export function AutoLayoutSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const [independent, setIndependent] = useState(false);
  // Un clic en la manija de un espacio, en el lienzo, lleva a escribir su valor.
  const section = useRef<HTMLElement>(null);
  const spacing = usePanelStore((state) => state.spacing);
  useEffect(() => {
    if (!spacing) return;
    const side = SIDE_FIELDS[spacing];
    const find = (field: string) =>
      section.current?.querySelector<HTMLInputElement>(`[data-field="${field}"] input`);
    const input = find(spacing) ?? (side ? find(side) : undefined);
    // Con márgenes distintos en cada lado, el campo que los junta no dice cuánto mide este.
    if (side && !find(spacing) && input?.value === '') {
      setIndependent(true);
      return;
    }
    usePanelStore.getState().setSpacing(undefined);
    input?.focus();
    input?.select();
  });
  if (!ids.every((id) => isFrameLike(session.doc.typeOf(id)))) return null;

  const withLayout = ids.filter((id) => propsOf(session, id).layout !== undefined);
  const layouts = withLayout.map((id) => propsOf(session, id).layout as AutoLayout);
  const first = layouts[0];
  const patch = (change: PatchLayoutArgs['patch'], mergeKey?: string) =>
    runCommand(session, patchLayout, {
      ids: withLayout,
      key: 'layout',
      patch: change,
      ...(mergeKey ? { mergeKey } : {}),
    });

  const header = (
    <header className="prop-section__header">
      <h3 className="prop-section__title">{t`Auto-layout`}</h3>
      {first ? (
        <Button
          className="icon-button"
          aria-label={t`Quitar el auto-layout`}
          onPress={() =>
            runCommand(session, updateNodes, { ids: withLayout, props: { layout: undefined } })
          }
        >
          <Minus aria-hidden="true" />
        </Button>
      ) : (
        <Button
          className="icon-button"
          aria-label={t`Agregar auto-layout`}
          onPress={() => runCommand(session, addLayoutToFrames, { ids })}
        >
          <Plus aria-hidden="true" />
        </Button>
      )}
    </header>
  );
  if (!first) {
    return (
      <section className="prop-section" aria-label={t`Auto-layout`}>
        {header}
      </section>
    );
  }

  const mode = common(layouts, (layout) => layout.mode);
  const grid = mode === 'grid';
  const horizontal = mode !== 'vertical';
  const padding = (side: 'top' | 'right' | 'bottom' | 'left') =>
    common(layouts, (layout) => layout.padding[side]);
  const sidesOf = (
    a: 'top' | 'right' | 'left' | 'bottom',
    b: 'top' | 'right' | 'left' | 'bottom',
  ) =>
    common(layouts, (layout) =>
      layout.padding[a] === layout.padding[b] ? layout.padding[a] : null,
    );
  const primary = common(layouts, (layout) => layout.primaryAlign);
  const counter = common(layouts, (layout) => layout.counterAlign);
  const wrap = common(layouts, (layout) => layout.wrap);
  const showSides = independent;

  const number = (
    field: SpacingField,
    label: string,
    value: number | null,
    onChange: (next: number) => void,
    prefix: ReactNode,
    emptyLabel = t`Mixto`,
  ) => (
    <NumberField
      field={field}
      label={label}
      prefix={prefix}
      value={value}
      mixedLabel={emptyLabel}
      minValue={0}
      onChange={onChange}
    />
  );

  const alignment = (
    <div className="layout-align-row">
      <div className="layout-align" role="toolbar" aria-label={t`Alineación`}>
        {[0, 1, 2].flatMap((row) =>
          [0, 1, 2].map((column) => {
            // En horizontal, la columna es el eje principal; en vertical, la fila.
            const along = ALIGN_STEPS[horizontal ? column : row] as (typeof ALIGN_STEPS)[number];
            const across = ALIGN_STEPS[horizontal ? row : column] as (typeof ALIGN_STEPS)[number];
            const selected =
              counter === across && (primary === along || primary === 'space-between');
            return (
              <Button
                key={`${row}-${column}`}
                className="layout-align__cell"
                aria-label={i18n._(ALIGN_LABELS[row]?.[column] as MessageDescriptor)}
                aria-pressed={selected}
                onPress={() => patch({ primaryAlign: along, counterAlign: across })}
              >
                <span aria-hidden="true" />
              </Button>
            );
          }),
        )}
      </div>
      {grid ? null : (
        <Button
          className="icon-button layout-align__spread"
          aria-label={t`Espacio distribuido`}
          aria-pressed={primary === 'space-between'}
          onPress={() =>
            patch({ primaryAlign: primary === 'space-between' ? 'start' : 'space-between' })
          }
        >
          {horizontal ? (
            <SeparatorVertical aria-hidden="true" />
          ) : (
            <SeparatorHorizontal aria-hidden="true" />
          )}
        </Button>
      )}
    </div>
  );

  return (
    <section className="prop-section" aria-label={t`Auto-layout`} ref={section}>
      {header}
      <ToggleButtonGroup
        className="toggle-group layout-mode"
        aria-label={t`Dirección del auto-layout`}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={mode === null ? [] : [mode]}
        onSelectionChange={(keys) => {
          const [next] = [...keys];
          if (next === 'grid') {
            // Una grilla nueva arranca pareja: tantas columnas como para quedar casi cuadrada.
            const count = Math.max(...withLayout.map((id) => session.doc.childrenOf(id).length));
            patch({
              mode: 'grid',
              ...(layouts.every((layout) => layout.columns.length === 0)
                ? {
                    columns: Array(Math.min(12, Math.max(2, Math.ceil(Math.sqrt(count))))).fill(
                      '1fr',
                    ),
                  }
                : {}),
              ...(layouts.every((layout) => layout.counterGap === 0) && first.gap > 0
                ? { counterGap: first.gap }
                : {}),
            });
          } else if (next === 'horizontal' || next === 'vertical') patch({ mode: next });
        }}
      >
        <ToggleButton id="horizontal" className="icon-button" aria-label={t`Horizontal`}>
          <ArrowRight aria-hidden="true" />
        </ToggleButton>
        <ToggleButton id="vertical" className="icon-button" aria-label={t`Vertical`}>
          <ArrowDown aria-hidden="true" />
        </ToggleButton>
        <ToggleButton id="grid" className="icon-button" aria-label={t`Cuadrícula`}>
          <Grid3x3 aria-hidden="true" />
        </ToggleButton>
      </ToggleButtonGroup>

      {grid ? (
        <>
          <div className="prop-grid">
            <NumberField
              label={t`Cantidad de columnas`}
              prefix={<Columns3 aria-hidden="true" />}
              value={common(layouts, (layout) => layout.columns.length)}
              mixedLabel={t`Mixto`}
              minValue={1}
              maxValue={MAX_TRACKS}
              onChange={(count) => patch({ columns: resizeTracks(first.columns, count, '1fr') })}
            />
            <NumberField
              label={t`Cantidad de filas`}
              prefix={<Rows3 aria-hidden="true" />}
              value={common(layouts, (layout) => layout.rows.length || null)}
              mixedLabel={t`Auto`}
              minValue={0}
              maxValue={MAX_TRACKS}
              onChange={(count) => patch({ rows: resizeTracks(first.rows, count, 'auto') })}
            />
          </div>
          {alignment}
          <div className="layout-tracks">
            <TracksInput
              label={t`Ancho de las columnas`}
              value={common(layouts, (layout) => tracksText(layout.columns))}
              onCommit={(columns) => patch({ columns })}
            />
            <TracksInput
              label={t`Alto de las filas`}
              value={common(layouts, (layout) => tracksText(layout.rows))}
              onCommit={(rows) => patch({ rows })}
            />
          </div>
          <div className="prop-grid">
            {number(
              'gap',
              t`Espacio entre columnas`,
              common(layouts, (layout) => layout.gap),
              (gap) => patch({ gap }, 'layout-gap'),
              <Columns3 aria-hidden="true" />,
            )}
            {number(
              'counterGap',
              t`Espacio entre filas`,
              common(layouts, (layout) => layout.counterGap),
              (counterGap) => patch({ counterGap }, 'layout-counter-gap'),
              <Rows3 aria-hidden="true" />,
            )}
          </div>
        </>
      ) : (
        <>
          {alignment}
          <div className="prop-grid">
            {number(
              'gap',
              t`Espacio entre elementos`,
              primary === 'space-between' ? null : common(layouts, (layout) => layout.gap),
              // Escribir un número deja de repartir el espacio (como "Auto" en Figma).
              (gap) =>
                patch(
                  { gap, ...(primary === 'space-between' ? { primaryAlign: 'start' } : {}) },
                  'layout-gap',
                ),
              horizontal ? <Columns3 aria-hidden="true" /> : <Rows3 aria-hidden="true" />,
              primary === 'space-between' ? t`Auto` : undefined,
            )}
          </div>
          {mode === 'horizontal' ? (
            <>
              <Checkbox
                className="checkbox"
                isSelected={wrap === true}
                isIndeterminate={wrap === null}
                onChange={(next) => patch({ wrap: next })}
              >
                <span className="checkbox__box" aria-hidden="true" />
                {t`Envolver`}
              </Checkbox>
              {wrap === true ? (
                <div className="prop-grid">
                  {number(
                    'counterGap',
                    t`Espacio entre filas`,
                    common(layouts, (layout) => layout.counterGap),
                    (counterGap) => patch({ counterGap }, 'layout-counter-gap'),
                    <Rows3 aria-hidden="true" />,
                  )}
                </div>
              ) : null}
            </>
          ) : null}
        </>
      )}

      <header className="prop-section__header layout-padding__header">
        <h4 className="prop-section__subtitle">{t`Margen interno`}</h4>
        <Button
          className="icon-button"
          aria-label={t`Márgenes independientes`}
          aria-pressed={showSides}
          onPress={() => setIndependent(!showSides)}
        >
          <Maximize aria-hidden="true" />
        </Button>
      </header>
      {showSides ? (
        <div className="prop-grid prop-grid--four">
          {(
            [
              ['top', t`Margen interno arriba`],
              ['right', t`Margen interno a la derecha`],
              ['bottom', t`Margen interno abajo`],
              ['left', t`Margen interno a la izquierda`],
            ] as const
          ).map(([side, label]) => (
            <NumberField
              key={side}
              field={side}
              label={label}
              value={padding(side)}
              mixedLabel={t`Mixto`}
              minValue={0}
              onChange={(next) => patch({ padding: { [side]: next } }, `layout-padding-${side}`)}
            />
          ))}
        </div>
      ) : (
        <div className="prop-grid">
          <NumberField
            field="padding-x"
            label={t`Margen interno horizontal`}
            prefix={<SeparatorVertical aria-hidden="true" />}
            value={sidesOf('left', 'right')}
            mixedLabel={t`Mixto`}
            minValue={0}
            onChange={(next) => patch({ padding: { left: next, right: next } }, 'layout-padding-x')}
          />
          <NumberField
            field="padding-y"
            label={t`Margen interno vertical`}
            prefix={<SeparatorHorizontal aria-hidden="true" />}
            value={sidesOf('top', 'bottom')}
            mixedLabel={t`Mixto`}
            minValue={0}
            onChange={(next) => patch({ padding: { top: next, bottom: next } }, 'layout-padding-y')}
          />
        </div>
      )}
    </section>
  );
}

// ── Cómo se acomoda un nodo ───────────────────────────────────────────────────

/**
 * "Redimensionar": ancho y alto fijos, ajustados al contenido (marcos con auto-layout y
 * textos) o que llenan el contenedor (hijos de un auto-layout); la posición absoluta y, en
 * una grilla, la celda que ocupa.
 */
export function ResizingSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const infos = ids.map((id) => ({
    id,
    ...propsOf(session, id),
    text: textModeOf(session, id),
    parent: parentLayoutOf(session, id),
  }));
  const inLayout = infos.every((info) => info.parent !== undefined);
  const hasLayout = infos.every((info) => info.layout !== undefined);
  const canHug = infos.every((info) => info.layout !== undefined || info.text !== undefined);
  if (!inLayout && !hasLayout) return null;

  const absolute = common(infos, (info) =>
    inLayout ? (info.layoutChild?.absolute ?? false) : null,
  );
  const allAbsolute = absolute === true;
  const stateOf = (info: (typeof infos)[number], axis: LayoutAxis): Sizing => {
    if (info.parent && info.layoutChild?.[axis] === 'fill') return 'fill';
    // Un texto se ajusta según su modo: solo, crece con lo escrito.
    if (info.text) {
      const hugs = axis === 'horizontal' ? info.text === 'width-and-height' : info.text !== 'none';
      return hugs ? 'hug' : 'fixed';
    }
    if (info.layout ? info.layout.sizing[axis] === 'hug' : info.layoutChild?.[axis] === 'hug') {
      return 'hug';
    }
    return 'fixed';
  };
  const sizingOptions = (axis: LayoutAxis) => {
    const icon = (id: Sizing) => {
      const Icon = SIZING_ICONS[axis][id];
      // La regla del alto va parada.
      const turned = axis === 'vertical' && id === 'fixed';
      return (
        <Icon aria-hidden="true" {...(turned ? { style: { transform: 'rotate(90deg)' } } : {})} />
      );
    };
    return [
      { id: 'fixed' as const, label: t`Fijo`, icon: icon('fixed') },
      ...(canHug
        ? [{ id: 'hug' as const, label: t`Ajustar al contenido`, icon: icon('hug') }]
        : []),
      ...(inLayout ? [{ id: 'fill' as const, label: t`Llenar`, icon: icon('fill') }] : []),
    ];
  };
  const patchChild = (change: PatchLayoutArgs['patch'], mergeKey?: string) =>
    runCommand(session, patchLayout, {
      ids,
      key: 'layoutChild',
      patch: change,
      ...(mergeKey ? { mergeKey } : {}),
    });

  const gridParents = inLayout && infos.every((info) => info.parent?.mode === 'grid');
  const placement = (key: 'gridColumn' | 'gridRow', field: 'start' | 'span'): number | null =>
    common(infos, (info) => info.layoutChild?.[key]?.[field]);
  const place = (key: 'gridColumn' | 'gridRow', field: 'start' | 'span', next: number) => {
    const current: GridPlacement | undefined = infos[0]?.layoutChild?.[key];
    patchChild({ [key]: { start: current?.start ?? 1, span: current?.span ?? 1, [field]: next } });
  };

  return (
    <section className="prop-section" aria-label={t`Redimensionar`}>
      <h3 className="prop-section__title">{t`Redimensionar`}</h3>
      {allAbsolute ? null : (
        <div className="prop-grid">
          <IconChoice
            label={t`Ajuste horizontal`}
            options={sizingOptions('horizontal')}
            value={common(infos, (info) => stateOf(info, 'horizontal')) ?? undefined}
            onChange={(value) =>
              runCommand(session, setResizing, { ids, axis: 'horizontal', value })
            }
          />
          <IconChoice
            label={t`Ajuste vertical`}
            options={sizingOptions('vertical')}
            value={common(infos, (info) => stateOf(info, 'vertical')) ?? undefined}
            onChange={(value) => runCommand(session, setResizing, { ids, axis: 'vertical', value })}
          />
        </div>
      )}
      {inLayout ? (
        <Checkbox
          className="checkbox"
          isSelected={absolute === true}
          isIndeterminate={absolute === null}
          onChange={(next) => patchChild({ absolute: next })}
        >
          <span className="checkbox__box" aria-hidden="true" />
          {t`Posición absoluta`}
        </Checkbox>
      ) : null}
      {gridParents && !allAbsolute ? (
        <div className="prop-grid prop-grid--four">
          {(
            [
              ['gridColumn', 'start', t`Columna`],
              ['gridColumn', 'span', t`Columnas ocupadas`],
              ['gridRow', 'start', t`Fila`],
              ['gridRow', 'span', t`Filas ocupadas`],
            ] as const
          ).map(([key, field, label]) => (
            <NumberField
              key={`${key}-${field}`}
              label={label}
              value={placement(key, field)}
              mixedLabel={field === 'start' ? t`Auto` : t`Mixto`}
              minValue={1}
              onChange={(next) => place(key, field, Math.round(next))}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

// ── Constraints ───────────────────────────────────────────────────────────────

/** "Restricciones" de los hijos de un marco sin auto-layout: cómo siguen al marco al cambiar de tamaño. */
export function ConstraintsSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const eligible = ids.every((id) => {
    const parent = session.doc.parentOf(id);
    return (
      parent !== undefined &&
      isFrameLike(session.doc.typeOf(parent)) &&
      propsOf(session, parent).layout === undefined
    );
  });
  if (!eligible) return null;
  const read = <K extends keyof Constraints>(key: K, fallback: Constraints[K]) =>
    common(ids, (id) => propsOf(session, id).constraints?.[key] ?? fallback);
  const set = (change: Partial<Constraints>) =>
    runCommand(session, patchLayout, { ids, key: 'constraints', patch: change });

  return (
    <section className="prop-section" aria-label={t`Restricciones`}>
      <h3 className="prop-section__title">{t`Restricciones`}</h3>
      <div className="prop-grid">
        <ChoiceSelect<Constraints['horizontal']>
          label={t`Restricción horizontal`}
          options={[
            { id: 'left', label: t`Izquierda` },
            { id: 'right', label: t`Derecha` },
            { id: 'center', label: t`Centro` },
            { id: 'left-right', label: t`Izquierda y derecha` },
            { id: 'scale', label: t`Escala` },
          ]}
          value={read('horizontal', 'left')}
          onChange={(horizontal) => set({ horizontal })}
        />
        <ChoiceSelect<Constraints['vertical']>
          label={t`Restricción vertical`}
          options={[
            { id: 'top', label: t`Arriba` },
            { id: 'bottom', label: t`Abajo` },
            { id: 'center', label: t`Centro` },
            { id: 'top-bottom', label: t`Arriba y abajo` },
            { id: 'scale', label: t`Escala` },
          ]}
          value={read('vertical', 'top')}
          onChange={(vertical) => set({ vertical })}
        />
      </div>
    </section>
  );
}
