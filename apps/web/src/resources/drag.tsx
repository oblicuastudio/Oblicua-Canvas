import type { NodeId, Session, Vec2 } from '@oblicua-canvas/core';
import { type PointerEvent, type ReactNode, useRef } from 'react';
import { useViewStore } from '../canvas/view-store';
import { pasteParent } from '../clipboard';

/** Dónde entra un recurso: su centro, en coordenadas de la página, y su contenedor. */
export interface Place {
  readonly center: Vec2;
  readonly parent: NodeId;
}

/** Con un clic: en el centro de la vista, dentro del marco elegido si hay uno. */
export function defaultPlace(session: Session): Place {
  const view = useViewStore.getState().controller?.view;
  return {
    center: view ? { x: view.x + view.width / 2, y: view.y + view.height / 2 } : { x: 0, y: 0 },
    parent: pasteParent(session),
  };
}

/** Lo que hay que mover el puntero para que deje de ser un clic. */
const THRESHOLD = 5;

/**
 * Deja arrastrar un recurso al lienzo (ADR 0084): al soltarlo entra ahí, dentro del marco que
 * esté debajo. Con un dedo no arrastra, para poder desplazar la lista; un toque lo coloca.
 */
export function Draggable({
  children,
  disabled,
  onDrop,
}: {
  children: ReactNode;
  disabled: boolean;
  onDrop: (place: Place) => void;
}) {
  const drop = useRef(onDrop);
  drop.current = onDrop;

  const start = (event: PointerEvent<HTMLElement>) => {
    if (disabled || event.button !== 0 || event.pointerType === 'touch') return;
    const source = event.currentTarget.firstElementChild;
    const from = { x: event.clientX, y: event.clientY };
    const { pointerId } = event;
    let ghost: HTMLElement | undefined;

    const move = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      if (!ghost) {
        if (Math.hypot(next.clientX - from.x, next.clientY - from.y) < THRESHOLD || !source) return;
        const box = source.getBoundingClientRect();
        ghost = source.cloneNode(true) as HTMLElement;
        ghost.className += ' resource-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.removeAttribute('id');
        ghost.style.width = `${box.width}px`;
        ghost.style.height = `${box.height}px`;
        document.body.append(ghost);
      }
      ghost.style.translate = `${next.clientX}px ${next.clientY}px`;
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('keydown', cancel, true);
      ghost?.remove();
    };
    const up = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const dragged = ghost !== undefined;
      finish();
      if (!dragged) return;
      const { controller } = useViewStore.getState();
      const target = document.elementFromPoint(next.clientX, next.clientY);
      if (!controller || !target?.closest('.editor__canvas')) return;
      const center = controller.toPage(next.clientX, next.clientY);
      drop.current({ center, parent: controller.containerAt(center) });
    };
    const cancel = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !ghost) return;
      key.stopPropagation();
      finish();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('keydown', cancel, true);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrastrar es un atajo; el botón de adentro hace lo mismo con un clic o con Enter.
    <span className="draggable" onPointerDownCapture={start}>
      {children}
    </span>
  );
}
