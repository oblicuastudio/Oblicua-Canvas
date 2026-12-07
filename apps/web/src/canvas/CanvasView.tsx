import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblik/core';
import type { RGBA } from '@oblik/renderer';
import { EmptyState } from '@oblik/ui';
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { benchProbe } from '../bench';
import { CREATION_TOOLS, type CreatableKind, NODE_KINDS } from '../nodes';
import { useToolStore } from '../tools';
import { CanvasController } from './controller';
import { useRenderEngine } from './engine';
import { useViewStore } from './view-store';

/** Contorno de la selección: el acento de Oblicua (`--ob-accent`), visible sobre claro y oscuro. */
const SELECTION_COLOR: RGBA = { r: 0x8b / 255, g: 0x2c / 255, b: 0xf5 / 255, a: 1 };
/** Guías inteligentes: el magenta del gradiente de Oblicua Core, distinto de la selección. */
const GUIDE_COLOR: RGBA = { r: 1, g: 0x1a / 255, b: 0xb4 / 255, a: 1 };

/**
 * Lienzo infinito. Dibuja la página actual con CanvasKit; se navega con la rueda, el
 * trackpad, el puntero (botón del medio, espacio o Mano) y el teclado. Las herramientas
 * (seleccionar, mover, redimensionar, rotar, crear) las atiende `Interaction`.
 */
export function CanvasView({ session }: { session: Session | undefined }) {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const engine = useRenderEngine();
  const containerRef = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const tool = useToolStore((state) => state.active);
  const setZoom = useViewStore((state) => state.setZoom);
  const setBackend = useViewStore((state) => state.setBackend);
  const setController = useViewStore((state) => state.setController);
  const backend = useViewStore((state) => state.backend);
  const kind = CREATION_TOOLS[tool];
  // Los textos se leen al usarse, así siguen al idioma actual sin recrear el lienzo.
  const texts = useRef<{ label: (k: CreatableKind) => string; text: () => string }>({
    label: (k) => k,
    text: () => '',
  });
  texts.current = {
    label: (k) => runtime._(NODE_KINDS[k]?.label ?? { id: k }),
    text: () => t`Texto`,
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!session || engine.status !== 'ready' || !container) return;
    const probe = benchProbe;
    const controller = new CanvasController(engine.engine, session, container, {
      tool: () => useToolStore.getState().active,
      setTool: (next) => useToolStore.getState().setActive(next),
      label: (k) => texts.current.label(k),
      defaultText: () => texts.current.text(),
      onZoom: setZoom,
      selectionColor: SELECTION_COLOR,
      guideColor: GUIDE_COLOR,
      ...(probe ? { onFrame: (stats) => probe.frames.push(stats) } : {}),
    });
    setController(controller);
    setBackend(controller.backend);
    if (probe) probe.backend = controller.backend;
    setReady(true);
    return () => {
      controller.dispose();
      setController(undefined);
      setBackend(undefined);
      setReady(false);
    };
  }, [session, engine, setZoom, setBackend, setController]);

  return (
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
    >
      <p id="canvas-help" className="visually-hidden">
        {t`Con una capa seleccionada, las flechas la empujan y Tab pasa a la siguiente. Sin selección, las flechas desplazan la vista. Enter crea la forma de la herramienta activa. Ctrl+/ muestra todos los atajos.`}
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
