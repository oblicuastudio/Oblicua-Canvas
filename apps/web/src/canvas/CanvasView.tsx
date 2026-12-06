import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblik/core';
import type { RGBA } from '@oblik/renderer';
import { EmptyState } from '@oblik/ui';
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { benchProbe } from '../bench';
import { CREATION_TOOLS, createAt, NODE_KINDS } from '../nodes';
import { useToolStore } from '../tools';
import { CanvasController } from './controller';
import { useRenderEngine } from './engine';
import { useViewStore } from './view-store';

/** Contorno de la selección: el acento de Oblicua (`--ob-accent`), visible sobre claro y oscuro. */
const SELECTION_COLOR: RGBA = { r: 0x8b / 255, g: 0x2c / 255, b: 0xf5 / 255, a: 1 };

/**
 * Lienzo infinito. Dibuja la página actual con CanvasKit; se navega con la rueda, el
 * trackpad, el puntero (botón del medio, espacio o Mano) y el teclado. Con una herramienta
 * de forma, un clic crea la forma en ese punto de la página.
 */
export function CanvasView({ session }: { session: Session | undefined }) {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const engine = useRenderEngine();
  const containerRef = useRef<HTMLElement>(null);
  const controllerRef = useRef<CanvasController | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const tool = useToolStore((state) => state.active);
  const setTool = useToolStore((state) => state.setActive);
  const setZoom = useViewStore((state) => state.setZoom);
  const setBackend = useViewStore((state) => state.setBackend);
  const backend = useViewStore((state) => state.backend);
  const kind = CREATION_TOOLS[tool];

  useEffect(() => {
    const container = containerRef.current;
    if (!session || engine.status !== 'ready' || !container) return;
    const probe = benchProbe;
    const controller = new CanvasController(engine.engine, session, container, {
      isHandTool: () => useToolStore.getState().active === 'hand',
      onZoom: setZoom,
      selectionColor: SELECTION_COLOR,
      ...(probe ? { onFrame: (stats) => probe.frames.push(stats) } : {}),
    });
    controllerRef.current = controller;
    setBackend(controller.backend);
    if (probe) probe.backend = controller.backend;
    setReady(true);
    return () => {
      controller.dispose();
      controllerRef.current = undefined;
      setBackend(undefined);
      setReady(false);
    };
  }, [session, engine, setZoom, setBackend]);

  function onClick(event: MouseEvent<HTMLElement>) {
    const controller = controllerRef.current;
    if (controller?.takeSuppressedClick() || !session || !kind) return;
    // Si el lienzo todavía no cargó, la vista está en el origen al 100 %.
    const box = event.currentTarget.getBoundingClientRect();
    const point = controller?.toPage(event.clientX, event.clientY) ?? {
      x: event.clientX - box.left,
      y: event.clientY - box.top,
    };
    const label = runtime._(NODE_KINDS[kind]?.label ?? { id: kind });
    createAt(session, kind, point.x, point.y, label, t`Texto`);
    setTool('move');
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: crear con el puntero es un atajo; con teclado llega en H4.
    <main
      ref={containerRef}
      className="editor__canvas"
      aria-label={t`Lienzo`}
      aria-describedby="canvas-help"
      aria-busy={!ready}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: el lienzo recibe el teclado (flechas, espacio) para navegar.
      tabIndex={0}
      data-creating={kind ? '' : undefined}
      data-hand={tool === 'hand' ? '' : undefined}
      data-ready={ready ? '' : undefined}
      data-backend={backend}
      onClick={onClick}
    >
      <p id="canvas-help" className="visually-hidden">
        {t`Flechas o espacio y arrastrar: desplazar la vista. Ctrl+más y Ctrl+menos: acercar y alejar. Mayús+0: zoom al 100 %. Mayús+1: ver todo. Mayús+2: ver la selección.`}
      </p>
      {engine.status === 'error' ? (
        <div className="canvas__message">
          <EmptyState
            icon={<TriangleAlert />}
            title={t`No se pudo iniciar el lienzo`}
            description={t`El navegador no pudo cargar el motor de dibujo. Recarga la página para intentarlo de nuevo.`}
          />
        </div>
      ) : !ready ? (
        <div className="canvas__message">
          <EmptyState icon={<LoaderCircle />} title={t`Cargando el lienzo…`} />
        </div>
      ) : null}
    </main>
  );
}
