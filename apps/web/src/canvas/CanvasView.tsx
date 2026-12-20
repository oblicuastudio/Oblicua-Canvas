import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import type { RGBA } from '@oblicua-canvas/renderer';
import { EmptyState } from '@oblicua-canvas/ui';
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { benchProbe } from '../bench';
import { PresenceLayer } from '../collab/PresenceLayer';
import { CommentLayer } from '../comments/CommentLayer';
import { usePendingThread } from '../comments/comments-ui';
import { useDevMode } from '../devmode/devmode';
import { MeasureLayer } from '../devmode/MeasureLayer';
import { useDocument, useDocumentVersion, useSelection } from '../document';
import { CREATION_TOOLS, type CreatableKind, NODE_KINDS } from '../nodes';
import { useToolStore } from '../tools';
import { ConnectedPlus } from '../whiteboard/ConnectedPlus';
import { ConnectorToolbar } from '../whiteboard/ConnectorToolbar';
import { ReactionsLayer } from '../whiteboard/ReactionsLayer';
import { SessionStatus } from '../whiteboard/SessionStatus';
import { ShapeToolbar } from '../whiteboard/ShapeToolbar';
import { StickyToolbar } from '../whiteboard/StickyToolbar';
import { VotesLayer } from '../whiteboard/VotesLayer';
import { CanvasController } from './controller';
import { useRenderEngine } from './engine';
import { Rulers } from './Rulers';
import { useViewStore } from './view-store';

/** Contorno de la selección: el acento de Oblicua (`--ob-accent`), visible sobre claro y oscuro. */
const SELECTION_COLOR: RGBA = { r: 0x8b / 255, g: 0x2c / 255, b: 0xf5 / 255, a: 1 };
/** Guías inteligentes: el magenta del gradiente de Oblicua Core, distinto de la selección. */
const GUIDE_COLOR: RGBA = { r: 1, g: 0x1a / 255, b: 0xb4 / 255, a: 1 };
/** Guías de la página: el celeste de Oblicua Core. */
const PAGE_GUIDE_COLOR: RGBA = { r: 0x10 / 255, g: 0xd0 / 255, b: 1, a: 1 };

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
  const rulers = useViewStore((state) => state.rulers);
  const controller = useViewStore((state) => state.controller);
  const documentState = useDocument();
  const devMode = useDevMode((state) => state.active);
  const comments = documentState.status === 'ready' ? documentState.document.comments : undefined;
  // Un aviso de comentario lleva a su hilo cuando el lienzo está listo (ADR 0086).
  usePendingThread(session, comments, ready);
  useDocumentVersion(session);
  const selection = useSelection(session);
  const selectionBounds = selection.length > 0 ? session?.selectionBounds() : undefined;
  const kind = CREATION_TOOLS[tool];
  // Los textos se leen al usarse, así siguen al idioma actual sin recrear el lienzo.
  const texts = useRef<{
    label: (k: CreatableKind | 'vector') => string;
    text: () => string;
    editing: (name: string) => string;
  }>({
    label: (k) => k,
    text: () => '',
    editing: (name) => name,
  });
  texts.current = {
    label: (k) => runtime._(NODE_KINDS[k]?.label ?? { id: k }),
    text: () => t`Texto`,
    editing: (name) => t`Editar el texto «${name}»`,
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
      textAriaLabel: (name) => texts.current.editing(name),
      onZoom: setZoom,
      selectionColor: SELECTION_COLOR,
      guideColor: GUIDE_COLOR,
      pageGuideColor: PAGE_GUIDE_COLOR,
      rulers: () => useViewStore.getState().rulers,
      onView: (camera, viewport) => useViewStore.getState().setView(camera, viewport),
      ...(probe ? { onFrame: (stats) => probe.frames.push(stats) } : {}),
    });
    setController(controller);
    setBackend(controller.backend);
    // Elegir otra herramienta termina la edición de texto.
    const stopTools = useToolStore.subscribe((state, previous) => {
      if (state.active !== previous.active) controller.toolChanged(previous.active);
    });
    if (probe) {
      probe.backend = controller.backend;
      const heap = engine.engine.ck as unknown as { HEAPU8?: Uint8Array };
      probe.wasmBytes = () => heap.HEAPU8?.byteLength ?? 0;
    }
    setReady(true);
    return () => {
      stopTools();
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
      data-commenting={tool === 'comment' ? '' : undefined}
      data-devmode={devMode ? '' : undefined}
      data-ready={ready ? '' : undefined}
      data-backend={backend}
      data-rulers={rulers && ready ? '' : undefined}
    >
      {ready && session && comments && tool === 'comment' ? (
        <CommentLayer session={session} comments={comments} />
      ) : null}
      {ready && session ? <MeasureLayer session={session} container={containerRef} /> : null}
      {ready && session ? <StickyToolbar session={session} /> : null}
      {ready && session ? <ShapeToolbar session={session} /> : null}
      {ready && session ? <ConnectorToolbar session={session} /> : null}
      {ready && session ? <ConnectedPlus session={session} /> : null}
      {ready && session ? <ReactionsLayer session={session} /> : null}
      {ready && session ? <VotesLayer session={session} /> : null}
      {ready && session ? <SessionStatus session={session} /> : null}
      {ready && session ? <PresenceLayer session={session} container={containerRef} /> : null}
      {rulers && ready && controller ? (
        <Rulers
          selection={selectionBounds}
          onGuideStart={(axis, event) => controller.beginRulerGuide(axis, event)}
          onGuideMove={(event) => controller.moveRulerGuide(event)}
          onGuideEnd={(event) => controller.endRulerGuide(event)}
        />
      ) : null}
      <p id="canvas-help" className="visually-hidden">
        {t`Con una capa seleccionada, las flechas la empujan y Tab pasa a la siguiente. Sin selección, las flechas desplazan la vista. Enter crea la forma de la herramienta activa. Ctrl+/ abre las acciones rápidas y Ctrl+Mayús+? muestra todos los atajos.`}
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
