import { useLingui } from '@lingui/react/macro';
import { applyToPoint, type Session, type Vec2 } from '@oblicua-canvas/core';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import type { Peer } from '@oblicua-canvas/sync';
import { Button } from '@oblicua-canvas/ui';
import { type CSSProperties, type RefObject, useEffect } from 'react';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { publishCursor, stopFollowing, usePresenceStore } from './presence';

/** Contorno de un nodo en la página (gira con él), o su caja si no tiene tamaño propio. */
function outline(session: Session, id: string): Vec2[] | undefined {
  const doc = session.doc;
  const local = doc.localBounds(id);
  if (local && 'size' in doc.require(id)) {
    const world = doc.worldTransform(id);
    return [
      { x: local.x, y: local.y },
      { x: local.x + local.width, y: local.y },
      { x: local.x + local.width, y: local.y + local.height },
      { x: local.x, y: local.y + local.height },
    ].map((point) => applyToPoint(world, point));
  }
  const box = doc.worldBounds(id);
  if (!box) return undefined;
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
}

interface PresenceLayerProps {
  session: Session;
  /** Lienzo: ahí se escucha el puntero propio. */
  container: RefObject<HTMLElement | null>;
}

/**
 * Presencia sobre el lienzo (H20): el puntero y la selección de cada persona que está en la
 * misma página, en su color y con su nombre. Es interfaz, no documento: va en el DOM, encima
 * del lienzo, y no recibe el puntero.
 */
export function PresenceLayer({ session, container }: PresenceLayerProps) {
  const { t } = useLingui();
  const peers = usePresenceStore((state) => state.peers);
  const following = usePresenceStore((state) => state.following);
  const active = usePresenceStore((state) => state.presence !== undefined);
  const camera = useViewStore((state) => state.camera);
  useDocumentVersion(session);
  useSelection(session);
  const page = session.currentPage;

  // El puntero propio, en coordenadas de la página.
  useEffect(() => {
    const element = container.current;
    if (!element || !active) return;
    const move = (event: PointerEvent) => {
      const controller = useViewStore.getState().controller;
      if (controller) publishCursor(controller.toPage(event.clientX, event.clientY));
    };
    const leave = () => publishCursor(null);
    element.addEventListener('pointermove', move, { passive: true });
    element.addEventListener('pointerleave', leave);
    return () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerleave', leave);
      publishCursor(null);
    };
  }, [container, active]);

  const here = peers.filter((peer) => peer.page === page);
  const followed = peers.find((peer) => peer.id === following);
  const toScreen = (point: Vec2) => pageToScreen(camera, point);

  const selections = here.flatMap((peer) =>
    peer.selection
      .filter((id) => session.doc.has(id) && session.doc.pageOf(id) === page)
      .map((id) => {
        const points = outline(session, id);
        return points
          ? {
              key: `${peer.id}:${id}`,
              color: peer.color,
              points: points
                .map(toScreen)
                .map((point) => `${point.x},${point.y}`)
                .join(' '),
            }
          : undefined;
      })
      .filter((item) => item !== undefined),
  );

  return (
    <>
      {following && followed ? (
        <div
          className="presence__follow"
          style={
            { '--peer-color': followed.color, '--peer-text': followed.textColor } as CSSProperties
          }
          data-testid="siguiendo"
          data-canvas-ui=""
        >
          <span className="presence__follow-label">{t`Siguiendo a ${followed.name}`}</span>
          <Button variant="ghost" onPress={stopFollowing} className="presence__stop">
            {t`Dejar de seguir`}
          </Button>
        </div>
      ) : null}
      {here.length > 0 ? (
        <div className="presence" aria-hidden="true">
          <svg className="presence__selections" role="presentation">
            {selections.map((selection) => (
              <polygon
                key={selection.key}
                points={selection.points}
                fill="none"
                stroke={selection.color}
                strokeWidth={1.5}
              />
            ))}
          </svg>
          {here.map((peer) =>
            peer.cursor ? <Cursor key={peer.id} peer={peer} at={toScreen(peer.cursor)} /> : null,
          )}
        </div>
      ) : null}
    </>
  );
}

function Cursor({ peer, at }: { peer: Peer; at: Vec2 }) {
  return (
    <div
      className="presence__cursor"
      data-peer={peer.name}
      style={
        {
          '--peer-color': peer.color,
          '--peer-text': peer.textColor,
          transform: `translate(${at.x}px, ${at.y}px)`,
        } as CSSProperties
      }
    >
      <svg
        className="presence__arrow"
        width="16"
        height="20"
        viewBox="0 0 16 20"
        role="presentation"
      >
        <path
          d="M1 1 L1 16 L5 12 L8 19 L11 17.6 L8 11 L14 11 Z"
          fill={peer.color}
          stroke="#fff"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
      <span className="presence__name">{peer.name}</span>
    </div>
  );
}
