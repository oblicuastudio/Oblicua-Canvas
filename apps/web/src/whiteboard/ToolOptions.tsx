import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { STAMPS, type Stamp } from '@oblicua-canvas/core';
import { Eraser, Highlighter, ImagePlus, PenLine } from 'lucide-react';
import { Button, ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { fileActions } from '../files/actions';
import {
  type DrawMode,
  HIGHLIGHTER_COLORS,
  MARKER_COLORS,
  MARKER_WEIGHTS,
  SHAPE_TOOLS,
  TOOLS,
  type ToolId,
  useToolStore,
} from '../tools';
import { cssColor } from './context-bar';
import { ShapePicker } from './ShapePicker';
import { STAMP_LABELS, StampBadge } from './StampBadge';
import './whiteboard.css';

const MODES: readonly { id: DrawMode; label: MessageDescriptor; Icon: typeof PenLine }[] = [
  { id: 'marker', label: msg`Lapicera`, Icon: PenLine },
  { id: 'highlighter', label: msg`Resaltador`, Icon: Highlighter },
  { id: 'eraser', label: msg`Borrador`, Icon: Eraser },
];

const MARKER_NAMES: readonly MessageDescriptor[] = [msg`Negro`, msg`Rojo`, msg`Azul`, msg`Verde`];
const HIGHLIGHTER_NAMES: readonly MessageDescriptor[] = [
  msg`Amarillo`,
  msg`Verde`,
  msg`Rosa`,
  msg`Celeste`,
];
const WEIGHT_NAMES: readonly MessageDescriptor[] = [msg`Fino`, msg`Medio`, msg`Grueso`];

/** Opciones de la Lapicera (ADR 0066): qué hace, color y grosor, todo a la vista. */
function MarkerOptions() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const tools = useToolStore();
  const highlighter = tools.drawMode === 'highlighter';
  const colors = highlighter ? HIGHLIGHTER_COLORS : MARKER_COLORS;
  const names = highlighter ? HIGHLIGHTER_NAMES : MARKER_NAMES;
  const color = highlighter ? tools.highlighterColor : tools.markerColor;
  return (
    <div className="shape-picker tool-options" data-testid="opciones-de-lapicera">
      <ToggleButtonGroup
        aria-label={t`Lapicera`}
        className="shape-toolbar__shapes"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[tools.drawMode]}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (next) tools.setDrawing({ drawMode: next as DrawMode });
        }}
      >
        {MODES.map(({ id, label, Icon }) => (
          <ToggleButton
            key={id}
            id={id}
            className="shape-toolbar__shape"
            aria-label={i18n._(label)}
          >
            <Icon size={17} aria-hidden="true" />
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {tools.drawMode === 'eraser' ? null : (
        <>
          <span className="shape-toolbar__divider" aria-hidden="true" />
          <ToggleButtonGroup
            aria-label={t`Color del trazo`}
            className="sticky-toolbar__colors"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[String(color)]}
            onSelectionChange={(keys) => {
              const [next] = keys;
              if (next === undefined) return;
              const index = Number(next);
              tools.setDrawing(highlighter ? { highlighterColor: index } : { markerColor: index });
            }}
          >
            {colors.map((value, index) => (
              <ToggleButton
                // biome-ignore lint/suspicious/noArrayIndexKey: la paleta es fija.
                key={index}
                id={String(index)}
                className="sticky-toolbar__color"
                aria-label={i18n._(names[index] ?? names[0] ?? msg`Color`)}
                style={{ background: cssColor(value) }}
              />
            ))}
          </ToggleButtonGroup>
          <span className="shape-toolbar__divider" aria-hidden="true" />
          <ToggleButtonGroup
            aria-label={t`Grosor`}
            className="shape-toolbar__shapes"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[String(tools.markerWeight)]}
            onSelectionChange={(keys) => {
              const [next] = keys;
              if (next !== undefined) tools.setDrawing({ markerWeight: Number(next) });
            }}
          >
            {MARKER_WEIGHTS.map((weight, index) => (
              <ToggleButton
                key={weight}
                id={String(index)}
                className="shape-toolbar__shape"
                aria-label={i18n._(WEIGHT_NAMES[index] ?? msg`Grosor`)}
              >
                <span className="tool-options__weight" style={{ height: 2 + index * 2.5 }} />
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </>
      )}
    </div>
  );
}

/** Los sellos a la vista; clic pone el elegido, Mayús+clic lanza una reacción. */
function StampPicker() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const stamp = useToolStore((state) => state.stamp);
  const setStamp = useToolStore((state) => state.setStamp);
  return (
    <div className="shape-picker tool-options" data-testid="selector-de-sello">
      <ToggleButtonGroup
        aria-label={t`Sello`}
        className="shape-toolbar__shapes"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[stamp]}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (next) setStamp(next as Stamp);
        }}
      >
        {STAMPS.map((id) => (
          <ToggleButton
            key={id}
            id={id}
            className="shape-toolbar__shape"
            aria-label={i18n._(STAMP_LABELS[id])}
          >
            <StampBadge stamp={id} size={22} />
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <span className="tool-options__hint">{t`Mayús+clic: reacción`}</span>
    </div>
  );
}

/**
 * Las formas de Diseño, a la vista con una de ellas elegida (como el menú de formas de Figma,
 * sin desplegable): rectángulo, línea, elipse, polígono, estrella e imagen.
 */
function DesignShapes() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const openShapes = useToolStore((state) => state.openShapes);
  return (
    <div className="shape-picker tool-options" data-testid="formas">
      <ToggleButtonGroup
        aria-label={t`Formas`}
        className="shape-toolbar__shapes"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[active]}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (next) openShapes(next as ToolId);
        }}
      >
        {SHAPE_TOOLS.map((id) => {
          const tool = TOOLS.find((candidate) => candidate.id === id);
          if (!tool) return null;
          const { Icon } = tool;
          return (
            <ToggleButton
              key={id}
              id={id}
              className="shape-toolbar__shape"
              aria-label={i18n._(tool.label)}
            >
              <Icon size={17} aria-hidden="true" />
            </ToggleButton>
          );
        })}
      </ToggleButtonGroup>
      <span className="shape-toolbar__divider" aria-hidden="true" />
      <Button
        className="shape-toolbar__shape"
        aria-label={t`Colocar una imagen…`}
        onPress={() => {
          useToolStore.getState().setActive('move');
          void fileActions.placeImage();
        }}
      >
        <ImagePlus size={17} aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Las opciones de la herramienta elegida, a la vista debajo de la barra flotante. */
export function ToolOptions() {
  const active = useToolStore((state) => state.active);
  const shapesOpen = useToolStore((state) => state.shapesOpen);
  if (SHAPE_TOOLS.includes(active)) return shapesOpen ? <DesignShapes /> : null;
  if (active === 'shape') return <ShapePicker />;
  if (active === 'marker') return <MarkerOptions />;
  if (active === 'stamp') return <StampPicker />;
  return null;
}
