import type { CanvasKit } from '@oblik/renderer';
import wasmUrl from 'canvaskit-wasm/bin/canvaskit.wasm?url';
import { useEffect, useState } from 'react';

export type RendererModule = typeof import('@oblik/renderer');

export interface RenderEngine {
  module: RendererModule;
  ck: CanvasKit;
}

export type EngineState =
  | { status: 'loading' }
  | { status: 'ready'; engine: RenderEngine }
  | { status: 'error'; error: unknown };

let loading: Promise<RenderEngine> | undefined;

/**
 * Carga el renderer y el WASM de CanvasKit en segundo plano, una sola vez por página.
 * Arranca junto con la apertura del documento (Loro), así se descargan en paralelo y la
 * interfaz ya se ve mientras tanto (ADR 0015).
 */
export function loadRenderEngine(): Promise<RenderEngine> {
  loading ??= (async () => {
    const module = await import('@oblik/renderer');
    const ck = await module.loadCanvasKit({ wasmUrl });
    return { module, ck };
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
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
        console.error('Oblik: no se pudo cargar el render', error);
        if (active) setState({ status: 'error', error });
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return state;
}
