import CanvasKitInit, { type CanvasKit } from 'canvaskit-wasm';

export type { CanvasKit };

export interface LoadOptions {
  /**
   * URL del `canvaskit.wasm`. En el navegador la pasa la app (el empaquetador sabe dónde
   * queda); en Node se encuentra solo, al lado del módulo.
   */
  wasmUrl?: string;
}

let loading: Promise<CanvasKit> | undefined;

/** Carga CanvasKit una sola vez (el WASM pesa unos 2 MiB con brotli: ADR 0015). */
export function loadCanvasKit(options: LoadOptions = {}): Promise<CanvasKit> {
  const { wasmUrl } = options;
  loading ??= CanvasKitInit(wasmUrl ? { locateFile: () => wasmUrl } : {}).catch(
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}
