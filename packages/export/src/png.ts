import type { NodeId } from '@oblicua-canvas/core';
import { type CanvasKit, encodePng, type Renderer } from '@oblicua-canvas/renderer';

/**
 * PNG de nodos (con sus hijos), con el mismo motor que la pantalla: lo que se exporta es lo
 * que se ve. Fondo transparente, recuadro de lo que dibujan (con trazos), a la escala pedida.
 * `undefined` si no dibujan nada.
 */
export function exportPng(
  ck: CanvasKit,
  renderer: Pick<Renderer, 'rasterizeNodes'>,
  ids: readonly NodeId[],
  scale = 1,
): Uint8Array | undefined {
  const image = renderer.rasterizeNodes(ids, scale);
  return image ? encodePng(ck, image) : undefined;
}
