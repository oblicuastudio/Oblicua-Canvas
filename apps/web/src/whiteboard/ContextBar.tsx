import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { useViewStore } from '../canvas/view-store';

const MARGIN = 8;

/**
 * Barra contextual sobre lo elegido en la Pizarra (ADR 0063 y 0064). Va centrada sobre lo
 * elegido, pero se corre para no quedar debajo de las tarjetas flotantes ni salirse del lienzo,
 * y pasa a dos filas si no entra.
 */
export function ContextBar({
  place,
  className,
  children,
}: {
  place: { left: number; top: number; below: boolean };
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const controller = useViewStore((state) => state.controller);

  useLayoutEffect(() => {
    const element = ref.current;
    const container = element?.offsetParent;
    if (!element || !(container instanceof HTMLElement)) return;
    const insets = controller?.safeInsets() ?? { left: 0, right: 0 };
    // Si no entra en la parte libre del lienzo, pasa a dos filas.
    const free = container.clientWidth - insets.left - insets.right - MARGIN * 2;
    element.style.maxWidth = `${Math.max(160, free)}px`;
    const half = element.offsetWidth / 2;
    const min = insets.left + MARGIN + half;
    const max = container.clientWidth - insets.right - MARGIN - half;
    const left = max < min ? (min + max) / 2 : Math.min(Math.max(place.left, min), max);
    element.style.left = `${left}px`;
  });

  return (
    <div
      ref={ref}
      className={className}
      // Interfaz sobre el lienzo: tocarla no cambia la selección.
      data-canvas-ui=""
      data-below={place.below ? '' : undefined}
      style={{ left: place.left, top: place.top }}
    >
      {children}
    </div>
  );
}
