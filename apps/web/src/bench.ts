import type { FrameStats, RenderBackend } from '@oblicua-canvas/renderer';

/**
 * Modo de medición: `?escena=sintetica&nodos=10000` abre un documento sintético en memoria
 * (no se guarda ni se sincroniza) y registra el tiempo de cada cuadro en `window.__oblicua`.
 * Lo usa la línea base de fps (`pnpm bench:fps`, docs/adr/0020-render-del-lienzo.md).
 */
export interface BenchConfig {
  nodes: number;
}

export interface BenchProbe {
  frames: FrameStats[];
  backend: RenderBackend | undefined;
  /** Bytes del heap de WASM de CanvasKit (para medir la memoria). */
  wasmBytes?: () => number;
}

declare global {
  interface Window {
    __oblicua?: BenchProbe;
  }
}

const MAX_NODES = 100_000;

export function readBenchConfig(search: string): BenchConfig | undefined {
  const params = new URLSearchParams(search);
  if (params.get('escena') !== 'sintetica') return undefined;
  const nodes = Number(params.get('nodos') ?? '10000');
  return {
    nodes: Number.isFinite(nodes) ? Math.min(MAX_NODES, Math.max(1, Math.round(nodes))) : 10_000,
  };
}

export const benchConfig: BenchConfig | undefined =
  typeof location === 'undefined' ? undefined : readBenchConfig(location.search);

/** Sonda de medición, solo en modo de medición. */
export const benchProbe: BenchProbe | undefined = benchConfig
  ? { frames: [], backend: undefined }
  : undefined;

if (benchProbe && typeof window !== 'undefined') window.__oblicua = benchProbe;
