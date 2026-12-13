import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { SHAPE_KINDS, type ShapeKind } from '@oblicua-canvas/core';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { useToolStore } from '../tools';
import { SHAPE_LABELS, ShapeIcon } from './ShapeToolbar';
import './whiteboard.css';

/**
 * Con la herramienta Forma con texto, las ocho formas a la vista debajo de la barra flotante
 * (como el panel de formas de FigJam). La elegida es la que se dibuja.
 */
export function ShapePicker() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const shapeKind = useToolStore((state) => state.shapeKind);
  const setShapeKind = useToolStore((state) => state.setShapeKind);
  if (active !== 'shape') return null;
  return (
    <div className="shape-picker" data-testid="selector-de-forma">
      <ToggleButtonGroup
        aria-label={t`Forma que se dibuja`}
        className="shape-toolbar__shapes"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[shapeKind]}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (next) setShapeKind(next as ShapeKind);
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
    </div>
  );
}
