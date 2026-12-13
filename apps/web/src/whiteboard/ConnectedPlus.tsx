import { useLingui } from '@lingui/react/macro';
import { type ConnectorSide, createConnected, type Session } from '@oblicua-canvas/core';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import { Plus } from 'lucide-react';
import { Button } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { useTextEditStore } from '../text/edit-store';
import { useToolStore } from '../tools';
import './whiteboard.css';

/** Distancia del "+" al borde de la nota o forma, en píxeles de pantalla. */
const OUTSET = 26;

const SIDES: readonly ConnectorSide[] = ['top', 'right', 'bottom', 'left'];

/**
 * El "+" de cada lado de una nota o forma elegida (ADR 0065), como en FigJam: crea al lado una
 * igual, conectada, y la deja lista para escribir.
 */
export function ConnectedPlus({ session }: { session: Session }) {
  const { t } = useLingui();
  const selection = useSelection(session);
  useDocumentVersion(session);
  const camera = useViewStore((state) => state.camera);
  const controller = useViewStore((state) => state.controller);
  const editing = useTextEditStore((state) => state.editing);
  const tool = useToolStore((state) => state.active);
  const doc = session.doc;

  const [only, ...rest] = selection;
  if (only === undefined || rest.length > 0 || editing || tool !== 'move') return null;
  if (session.readOnly || session.gestureActive || !doc.has(only)) return null;
  const type = doc.typeOf(only);
  if (type !== 'sticky' && type !== 'shapeWithText') return null;
  const box = doc.worldBounds(only);
  if (!box) return null;
  const topLeft = pageToScreen(camera, { x: box.x, y: box.y });
  const bottomRight = pageToScreen(camera, { x: box.x + box.width, y: box.y + box.height });
  const cx = (topLeft.x + bottomRight.x) / 2;
  const cy = (topLeft.y + bottomRight.y) / 2;
  const at: Record<ConnectorSide, { left: number; top: number }> = {
    top: { left: cx, top: topLeft.y - OUTSET },
    right: { left: bottomRight.x + OUTSET, top: cy },
    bottom: { left: cx, top: bottomRight.y + OUTSET },
    left: { left: topLeft.x - OUTSET, top: cy },
  };
  const labels: Record<ConnectorSide, string> = {
    top: t`Crear conectada arriba`,
    right: t`Crear conectada a la derecha`,
    bottom: t`Crear conectada abajo`,
    left: t`Crear conectada a la izquierda`,
  };

  return (
    <>
      {SIDES.map((side) => (
        <Button
          key={side}
          className="connected-plus"
          data-canvas-ui=""
          aria-label={labels[side]}
          style={at[side]}
          onPress={() => {
            if (session.gestureActive) return;
            session.execute(createConnected, { id: only, side });
            controller?.interaction.editSelectedText();
          }}
        >
          <Plus size={14} aria-hidden="true" />
        </Button>
      ))}
    </>
  );
}
