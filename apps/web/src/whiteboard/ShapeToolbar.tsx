import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  type Session,
  SHAPE_FILLS,
  SHAPE_KINDS,
  type ShapeFillName,
  type ShapeKind,
  setShapeFill,
  setShapeKind,
  shapeFillName,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { shapeOutline, shapeWithTextGeometry } from '@oblicua-canvas/renderer';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { useTextEditStore } from '../text/edit-store';
import { ContextBar } from './ContextBar';
import { boardTargets, contextBarPlacement, cssColor, svgPath } from './context-bar';
import './whiteboard.css';

/** Nombre visible de cada forma, en el orden en que se ofrecen. */
export const SHAPE_LABELS: Readonly<Record<ShapeKind, MessageDescriptor>> = {
  square: msg`Cuadrado`,
  ellipse: msg`Círculo`,
  diamond: msg`Rombo`,
  triangle: msg`Triángulo`,
  parallelogram: msg`Paralelogramo`,
  cylinder: msg`Cilindro`,
  cloud: msg`Nube`,
  arrow: msg`Flecha`,
};

const FILL_LABELS: Readonly<Record<ShapeFillName, MessageDescriptor>> = {
  white: msg`Blanco`,
  yellow: msg`Amarillo`,
  pink: msg`Rosa`,
  green: msg`Verde`,
  blue: msg`Celeste`,
  violet: msg`Violeta`,
  orange: msg`Naranja`,
  gray: msg`Gris`,
};

const FILL_ORDER: readonly ShapeFillName[] = [
  'white',
  'gray',
  'yellow',
  'orange',
  'pink',
  'violet',
  'blue',
  'green',
];

/** El dibujo de una forma, chico, para los botones (el mismo contorno que el lienzo). */
export function ShapeIcon({ shape }: { shape: ShapeKind }) {
  // El cilindro va de pie y con el borde de su tapa; las demás, apaisadas.
  const tall = shape === 'cylinder';
  const width = tall ? 14 : 18;
  const height = tall ? 18 : 14;
  const geometry = shapeWithTextGeometry(shape, width, height);
  const outline = geometry.kind === 'path' ? geometry.outline : shapeOutline(shape, width, height);
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path
        d={svgPath(outline)}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        transform={`translate(${(20 - width) / 2} ${(20 - height) / 2})`}
      />
    </svg>
  );
}

/**
 * Barra contextual de las formas con texto (ADR 0064), como la de FigJam: flota sobre las
 * formas elegidas, con las ocho formas y los rellenos a la vista (sin desplegables).
 */
export function ShapeToolbar({ session }: { session: Session }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const selection = useSelection(session);
  useDocumentVersion(session);
  const camera = useViewStore((state) => state.camera);
  const editing = useTextEditStore((state) => state.editing);
  const doc = session.doc;

  const ids = boardTargets(session, 'shapeWithText', selection, editing?.id);
  if (ids.length === 0) return null;
  const place = contextBarPlacement(session, camera, ids);
  if (!place) return null;
  const nodes = ids.map((id) => doc.require(id) as NodePropsOf<'shapeWithText'>);
  const shapes = new Set(nodes.map((node) => node.shape));
  const fills = new Set(nodes.map((node) => shapeFillName(node)));
  const shape = shapes.size === 1 ? [...shapes][0] : undefined;
  const fill = fills.size === 1 ? [...fills][0] : undefined;

  return (
    <ContextBar className="sticky-toolbar shape-toolbar" place={place}>
      <ToggleButtonGroup
        aria-label={t`Tipo de forma`}
        className="shape-toolbar__shapes"
        selectionMode="single"
        selectedKeys={shape ? [shape] : []}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (!next || next === shape || session.gestureActive) return;
          session.execute(setShapeKind, { ids, shape: next as ShapeKind });
        }}
      >
        {SHAPE_KINDS.map((kind) => (
          <ToggleButton
            key={kind}
            id={kind}
            className="shape-toolbar__shape"
            aria-label={i18n._(SHAPE_LABELS[kind])}
          >
            <ShapeIcon shape={kind} />
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <span className="shape-toolbar__divider" aria-hidden="true" />
      <ToggleButtonGroup
        aria-label={t`Relleno de la forma`}
        className="sticky-toolbar__colors"
        selectionMode="single"
        selectedKeys={fill ? [fill] : []}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (!next || next === fill || session.gestureActive) return;
          session.execute(setShapeFill, { ids, fill: next as ShapeFillName });
        }}
      >
        {FILL_ORDER.map((name) => (
          <ToggleButton
            key={name}
            id={name}
            className="sticky-toolbar__color"
            aria-label={i18n._(FILL_LABELS[name])}
            style={{ background: cssColor(SHAPE_FILLS[name]) }}
          />
        ))}
      </ToggleButtonGroup>
    </ContextBar>
  );
}
