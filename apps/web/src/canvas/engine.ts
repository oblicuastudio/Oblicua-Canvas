import type { LayoutEngine } from '@oblicua-canvas/core';
import type { CanvasKit, TextEngine } from '@oblicua-canvas/renderer';
import type { PathBoolean } from '@oblicua-canvas/vector';
import wasmUrl from 'canvaskit-wasm/bin/canvaskit.wasm?url';
import { useEffect, useState } from 'react';
import { FontService } from '../fonts/service';
import { ImageService } from '../images/service';

export type RendererModule = typeof import('@oblicua-canvas/renderer');

export interface RenderEngine {
  module: RendererModule;
  ck: CanvasKit;
  /** Motor de texto: dibuja y mide (lo comparten el lienzo y la sesión). */
  text: TextEngine;
  /** Carga de fuentes: incluidas, Google Fonts y del equipo. */
  fonts: FontService;
  /** Imágenes: el almacén del dispositivo y las ya decodificadas. */
  images: ImageService;
  /** Operaciones booleanas (PathOps de Skia), para las booleanas vivas y aplanarlas. */
  pathOps: PathBoolean;
  /** Auto-layout (Taffy vía WASM); `undefined` si no se pudo cargar: los marcos conservan lo guardado. */
  layout: LayoutEngine | undefined;
}

export type EngineState =
  | { status: 'loading' }
  | { status: 'ready'; engine: RenderEngine }
  | { status: 'error'; error: unknown };

let loading: Promise<RenderEngine> | undefined;

/** El motor, si ya terminó de cargar (para quien no puede esperar, como el portapapeles). */
export let loadedEngine: RenderEngine | undefined;

/**
 * Carga el renderer, el WASM de CanvasKit y la fuente por defecto en segundo plano, una sola
 * vez por página.
 * Arranca junto con la apertura del documento (Loro), así se descargan en paralelo y la
 * interfaz ya se ve mientras tanto (ADR 0015).
 */
export function loadRenderEngine(): Promise<RenderEngine> {
  loading ??= (async () => {
    const module = await import('@oblicua-canvas/renderer');
    const library = new module.FontLibrary();
    const fonts = new FontService(library);
    // El WASM y la fuente por defecto se descargan en paralelo.
    const [ck, layout] = await Promise.all([
      module.loadCanvasKit({ wasmUrl }),
      loadLayout(),
      fonts.init(),
    ]);
    const text = new module.TextEngine(ck, library);
    text.onMissingCharacters((codepoints) => {
      void fonts.handleMissing(codepoints);
    });
    const images = new ImageService(new module.ImageLibrary(ck));
    const pathOps = module.canvasKitPathBoolean(ck);
    loadedEngine = { module, ck, text, fonts, images, pathOps, layout };
    return loadedEngine;
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

/** Motor de auto-layout: un fallo al cargarlo no impide editar (los marcos no se acomodan). */
async function loadLayout(): Promise<LayoutEngine | undefined> {
  try {
    const { loadLayoutEngine } = await import('@oblicua-canvas/layout');
    return await loadLayoutEngine();
  } catch (error) {
    console.error('Oblicua Canvas: no se pudo cargar el auto-layout', error);
    return undefined;
  }
}

export function useRenderEngine(): EngineState {
  const [state, setState] = useState<EngineState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    loadRenderEngine().then(
      (engine) => {
        if (active) setState({ status: 'ready', engine });
      },
      (error: unknown) => {
        console.error('Oblicua Canvas: no se pudo cargar el render', error);
        if (active) setState({ status: 'error', error });
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return state;
}
