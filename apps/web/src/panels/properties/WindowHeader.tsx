import { useLingui } from '@lingui/react/macro';
import { X } from 'lucide-react';
import { type PointerEvent, useContext, useRef } from 'react';
import { Button, OverlayTriggerStateContext } from 'react-aria-components';

/**
 * Barra de título de una ventana flotante (selector de color, efectos, estilos, variables):
 * muestra el nombre, cierra con la × y se arrastra para mover la ventana, como en Figma. La
 * ventana se mueve con `translate`, así no pelea con la posición que calcula el popover.
 */
export function WindowHeader({ title }: { title: string }) {
  const { t } = useLingui();
  const state = useContext(OverlayTriggerStateContext);
  const ref = useRef<HTMLDivElement>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    const header = ref.current;
    const win = header?.parentElement;
    if (!header || !win) return;
    event.preventDefault();
    const [startX, startY] = (win.style.translate || '0px 0px').split(' ').map(parseFloat) as [
      number,
      number,
    ];
    const originX = event.clientX;
    const originY = event.clientY;
    header.setPointerCapture(event.pointerId);
    header.dataset.dragging = '';
    const move = (next: globalThis.PointerEvent) => {
      win.style.translate = `${startX + next.clientX - originX}px ${startY + next.clientY - originY}px`;
    };
    const end = () => {
      delete header.dataset.dragging;
      header.removeEventListener('pointermove', move);
      header.removeEventListener('pointerup', end);
      header.removeEventListener('pointercancel', end);
    };
    header.addEventListener('pointermove', move);
    header.addEventListener('pointerup', end);
    header.addEventListener('pointercancel', end);
  };

  return (
    <div ref={ref} className="window-header" onPointerDown={onPointerDown}>
      <span className="window-header__title">{title}</span>
      <Button className="icon-button" aria-label={t`Cerrar`} onPress={() => state?.close()}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
