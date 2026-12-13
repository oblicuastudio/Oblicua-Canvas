/**
 * Motor de auto-layout en Cloudflare Workers (ADR 0072): Taffy busca su WASM con `fetch` o con
 * `fs`, y en un Worker no hay ninguno de los dos. Wrangler importa el `.wasm` como módulo
 * compilado y se inicia de forma sincrónica, una sola vez por instancia.
 */
import { TaffyLayoutEngine } from '@oblicua-canvas/layout';
import * as taffy from 'taffy-layout';
// @ts-expect-error: TypeScript ve los tipos de las funciones del WASM; Wrangler lo importa como
// un WebAssembly.Module (export por defecto).
import taffyWasm from '../node_modules/taffy-layout/pkg/taffy_wasm_bg.wasm';

let engine: TaffyLayoutEngine | undefined;

export async function workerLayoutEngine(): Promise<TaffyLayoutEngine> {
  if (!engine) {
    taffy.initSync({ module: taffyWasm as WebAssembly.Module });
    engine = new TaffyLayoutEngine(taffy);
  }
  return engine;
}
