import type { Session } from '@oblicua-canvas/core';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion } from '../document';
import { useReactions } from './reactions';
import { StampBadge } from './StampBadge';
import './whiteboard.css';

/** Las reacciones que vuelan sobre la página que se está mirando (ADR 0066). */
export function ReactionsLayer({ session }: { session: Session }) {
  const items = useReactions((state) => state.items);
  const camera = useViewStore((state) => state.camera);
  useDocumentVersion(session);
  const page = session.currentPage;
  const visible = items.filter((item) => item.page === page);
  if (visible.length === 0) return null;
  return (
    <div className="reactions" aria-hidden="true">
      {visible.map((item) => {
        const at = pageToScreen(camera, { x: item.x, y: item.y });
        return (
          <span key={item.key} className="reaction" style={{ left: at.x, top: at.y }}>
            <StampBadge stamp={item.emoji} size={44} />
            {item.name ? (
              <span className="reaction__name" style={{ background: item.color }}>
                {item.name}
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
