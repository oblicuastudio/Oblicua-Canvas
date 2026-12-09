import { type NodeId, type Rect, type Session, unionRects, type Vec2 } from '@oblicua-canvas/core';
import { cssNumber } from '@oblicua-canvas/export/css';
import { pageToScreen } from '@oblicua-canvas/renderer/camera';
import { type RefObject, useEffect, useState } from 'react';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { useToolStore } from '../tools';
import { useDevMode } from './devmode';
import { deepestNodeAt, measureBetween } from './measure';

interface MeasureLayerProps {
  session: Session;
  container: RefObject<HTMLElement | null>;
}

/**
 * Medidas sobre el lienzo (H22): con una capa elegida, en el modo desarrollador o con Alt, el
 * contorno de la capa bajo el puntero y las distancias entre las dos (como en Figma).
 */
export function MeasureLayer({ session, container }: MeasureLayerProps) {
  const devMode = useDevMode((state) => state.active);
  const tool = useToolStore((state) => state.active);
  const camera = useViewStore((state) => state.camera);
  const selection = useSelection(session);
  useDocumentVersion(session);
  const [alt, setAlt] = useState(false);
  const [hovered, setHovered] = useState<NodeId | undefined>();

  // Alt mide también en el modo diseño.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Alt') setAlt(true);
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === 'Alt') setAlt(false);
    };
    const reset = () => setAlt(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
    };
  }, []);

  const measuring = (devMode || alt) && selection.length > 0 && tool !== 'comment';

  // La capa bajo el puntero, una vez por cuadro.
  useEffect(() => {
    const element = container.current;
    if (!element || !measuring) {
      setHovered(undefined);
      return;
    }
    let frame = 0;
    let last: PointerEvent | undefined;
    const update = () => {
      frame = 0;
      const controller = useViewStore.getState().controller;
      if (!last || !controller) return;
      const point = controller.toPage(last.clientX, last.clientY);
      setHovered(deepestNodeAt(session, session.currentPage, point));
    };
    const move = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const leave = () => setHovered(undefined);
    element.addEventListener('pointermove', move, { passive: true });
    element.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerleave', leave);
    };
  }, [container, measuring, session]);

  if (!measuring || hovered === undefined || !session.doc.has(hovered)) return null;
  if (selection.includes(hovered)) return null;
  const boxes = selection
    .map((id) => (session.doc.has(id) ? session.doc.worldBounds(id) : undefined))
    .filter((box): box is Rect => box !== undefined);
  const selected = unionRects(boxes);
  const target = session.doc.worldBounds(hovered);
  if (!selected || !target) return null;

  const screen = (point: Vec2) => pageToScreen(camera, point);
  const topLeft = screen({ x: target.x, y: target.y });
  const lines = measureBetween(selected, target);
  return (
    <div className="measure" aria-hidden="true" data-testid="medidas">
      <svg className="measure__lines" role="presentation">
        <rect
          x={topLeft.x}
          y={topLeft.y}
          width={target.width * camera.zoom}
          height={target.height * camera.zoom}
          className="measure__target"
        />
        {lines.map((line) => {
          const from = screen(line.from);
          const to = screen(line.to);
          return (
            <line
              key={`${line.axis}:${from.x}:${from.y}:${to.x}:${to.y}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              className="measure__line"
            />
          );
        })}
      </svg>
      {lines.map((line) => {
        const from = screen(line.from);
        const to = screen(line.to);
        return (
          <span
            key={`label:${line.axis}:${from.x}:${from.y}:${to.x}:${to.y}`}
            className="measure__label"
            data-axis={line.axis}
            style={{ transform: `translate(${(from.x + to.x) / 2}px, ${(from.y + to.y) / 2}px)` }}
          >
            {cssNumber(line.distance)}
          </span>
        );
      })}
    </div>
  );
}
