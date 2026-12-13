import type { Session } from '@oblicua-canvas/core';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion } from '../document';
import { useVoting } from './session-tools';
import './whiteboard.css';

/**
 * Los votos sobre las notas y formas (ADR 0068): mientras se vota, solo los propios (como en
 * FigJam, para no influir); al terminar, los de todos.
 */
export function VotesLayer({ session }: { session: Session }) {
  const voting = useVoting();
  const camera = useViewStore((state) => state.camera);
  useDocumentVersion(session);
  if (!voting || voting.dismissed) return null;
  const counts = new Map<string, number>();
  if (voting.voting.ended) for (const [id, count] of voting.totals) counts.set(id, count);
  else for (const id of voting.mine) counts.set(id, (counts.get(id) ?? 0) + 1);
  const doc = session.doc;
  return (
    <div className="votes-layer" aria-hidden="true">
      {[...counts.entries()].map(([id, count]) => {
        if (!doc.has(id) || doc.pageOf(id) !== session.currentPage) return null;
        const box = doc.worldBounds(id);
        if (!box) return null;
        // Arriba a la izquierda: la otra esquina es la de los sellos.
        const at = pageToScreen(camera, { x: box.x, y: box.y });
        return (
          <span
            key={id}
            className="vote-badge"
            data-final={voting.voting.ended ? '' : undefined}
            style={{ left: at.x, top: at.y }}
          >
            {count}
          </span>
        );
      })}
    </div>
  );
}
