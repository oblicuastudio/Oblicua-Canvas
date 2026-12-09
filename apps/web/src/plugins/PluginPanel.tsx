import { useLingui } from '@lingui/react/macro';
import { Button } from '@oblicua-canvas/ui';
import { X } from 'lucide-react';
import { type PointerEvent, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { type RunningPlugin, usePlugins } from './store';

/**
 * Ventana flotante del plugin que corre: su interfaz en un iframe aislado, con el nombre y un
 * botón para cerrarlo en el encabezado, que también sirve para arrastrarla. Aparece cuando el
 * código principal terminó de correr; un plugin sin interfaz que sigue vivo muestra solo el
 * encabezado, para poder cerrarlo.
 */
export function PluginPanel() {
  const running = usePlugins((state) => state.running);
  return running ? <Panel key={running.token} running={running} /> : null;
}

interface Position {
  readonly left: number;
  readonly top: number;
}

function Panel({ running }: { running: RunningPlugin }) {
  const { t } = useLingui();
  const { manifest, ui, width, height, visible, close } = running;
  const name = manifest.name;
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [position, setPosition] = useState<Position>();
  const drag = useRef<{ x: number; y: number; left: number; top: number }>(undefined);

  // El iframe se conecta antes de que cargue, para no perder los mensajes que esperan.
  useLayoutEffect(() => {
    if (!ui) return;
    ui.bridge.attach(frameRef.current?.contentWindow ?? null);
    return () => ui.bridge.detach();
  }, [ui]);

  // Solo se aceptan mensajes del iframe del plugin (su origen es nulo: se compara la ventana).
  useEffect(() => {
    if (!ui) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== null && event.source === frameRef.current?.contentWindow) {
        ui.receive(event.data);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [ui]);

  // El foco queda en la ventana: Esc la cierra y Tab pasa al botón y a la interfaz.
  useEffect(() => panelRef.current?.focus({ preventScroll: true }), []);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    const box = panelRef.current?.getBoundingClientRect();
    if (!box) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, left: box.left, top: box.top };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const start = drag.current;
    if (!start) return;
    const box = panelRef.current?.getBoundingClientRect();
    const reach = 80;
    const left = start.left + event.clientX - start.x;
    const top = start.top + event.clientY - start.y;
    setPosition({
      left: Math.min(Math.max(left, reach - (box?.width ?? width)), window.innerWidth - reach),
      top: Math.min(Math.max(top, 0), window.innerHeight - 36),
    });
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <section
      ref={panelRef}
      className="plugin-panel"
      aria-labelledby={titleId}
      tabIndex={-1}
      hidden={!visible}
      style={{
        width: ui ? width : undefined,
        ...(position
          ? { left: position.left, top: position.top, right: 'auto', bottom: 'auto' }
          : {}),
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
    >
      <header
        className="plugin-panel__header"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span id={titleId} className="plugin-panel__title">
          {t`Plugin: ${name}`}
        </span>
        <Button variant="ghost" onPress={close} aria-label={t`Cerrar el plugin ${name}`}>
          <X aria-hidden="true" />
        </Button>
      </header>
      {ui ? (
        <iframe
          ref={frameRef}
          className="plugin-panel__frame"
          title={name}
          sandbox={ui.sandbox}
          srcDoc={ui.srcDoc}
          style={{ width, height }}
          onLoad={() => ui.bridge.markLoaded()}
        />
      ) : null}
    </section>
  );
}
