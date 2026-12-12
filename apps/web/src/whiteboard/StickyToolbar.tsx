import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  type NodeId,
  type Session,
  STICKY_COLORS,
  type StickyColorName,
  setStickyColor,
  unionRects,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { useTextEditStore } from '../text/edit-store';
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

const css = (color: { r: number; g: number; b: number }) =>
  `rgb(${Math.round(color.r * 255)} ${Math.round(color.g * 255)} ${Math.round(color.b * 255)})`;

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
  const ids: NodeId[] = [];
  const add = (id: NodeId | undefined) => {
    if (id === undefined || !doc.has(id)) return;
    if (doc.typeOf(id) === 'sticky') ids.push(id);
    else {
      const parent = doc.parentOf(id);
      if (parent !== undefined && doc.typeOf(parent) === 'sticky') ids.push(parent);
    }
  };
  if (editing) add(editing.id);
  else for (const id of selection) add(id);
  const unique = [...new Set(ids)];
  if (unique.length === 0 || session.readOnly) return null;
  if (!editing && unique.length !== selection.length) return null;

  const box = unionRects(
    unique.map((id) => doc.worldBounds(id)).filter((rect) => rect !== undefined),
  );
  if (!box) return null;
  const top = pageToScreen(camera, { x: box.x + box.width / 2, y: box.y });
  const bottom = pageToScreen(camera, { x: box.x + box.width / 2, y: box.y + box.height });
  // Arriba de las notas; si ahí la taparía la barra flotante, abajo.
  const below = top.y - 60 < 72;
  const colors = new Set(unique.map((id) => (doc.require(id) as NodePropsOf<'sticky'>).color));
  const current = colors.size === 1 ? [...colors][0] : undefined;

  return (
    <div
      className="sticky-toolbar"
      // Interfaz sobre el lienzo: tocarla no cambia la selección.
      data-canvas-ui=""
      data-below={below ? '' : undefined}
      style={{ left: top.x, top: below ? bottom.y + 14 : top.y - 14 }}
    >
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
            style={{ background: css(STICKY_COLORS[color.id]) }}
          />
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
