import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  type Session,
  STICKY_COLORS,
  type StickyColorName,
  setStickyColor,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { useTextEditStore } from '../text/edit-store';
import { ContextBar } from './ContextBar';
import { boardTargets, contextBarPlacement, cssColor } from './context-bar';
import './whiteboard.css';

const COLORS: readonly { id: StickyColorName; label: MessageDescriptor }[] = [
  { id: 'yellow', label: msg`Amarillo` },
  { id: 'pink', label: msg`Rosa` },
  { id: 'green', label: msg`Verde` },
  { id: 'blue', label: msg`Celeste` },
  { id: 'violet', label: msg`Violeta` },
  { id: 'orange', label: msg`Naranja` },
  { id: 'gray', label: msg`Gris` },
];

/**
 * Barra contextual de las notas adhesivas (ADR 0063), como la de FigJam: flota sobre las notas
 * elegidas, con sus colores a la vista (sin desplegables).
 */
export function StickyToolbar({ session }: { session: Session }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const selection = useSelection(session);
  useDocumentVersion(session);
  const camera = useViewStore((state) => state.camera);
  const editing = useTextEditStore((state) => state.editing);
  const doc = session.doc;

  // Las notas elegidas (o la del texto que se está escribiendo).
  const unique = boardTargets(session, 'sticky', selection, editing?.id);
  if (unique.length === 0) return null;
  const place = contextBarPlacement(session, camera, unique);
  if (!place) return null;
  const colors = new Set(unique.map((id) => (doc.require(id) as NodePropsOf<'sticky'>).color));
  const current = colors.size === 1 ? [...colors][0] : undefined;

  return (
    <ContextBar className="sticky-toolbar" place={place}>
      <ToggleButtonGroup
        aria-label={t`Color de la nota`}
        className="sticky-toolbar__colors"
        selectionMode="single"
        selectedKeys={current ? [current] : []}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (!next || next === current || session.gestureActive) return;
          session.execute(setStickyColor, { ids: unique, color: next as StickyColorName });
        }}
      >
        {COLORS.map((color) => (
          <ToggleButton
            key={color.id}
            id={color.id}
            className="sticky-toolbar__color"
            aria-label={i18n._(color.label)}
            style={{ background: cssColor(STICKY_COLORS[color.id]) }}
          />
        ))}
      </ToggleButtonGroup>
    </ContextBar>
  );
}
