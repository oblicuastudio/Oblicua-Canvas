import {
  applyToPoint,
  type DocumentStore,
  type NodeId,
  type Rect,
  rectCorners,
  type Vec2,
} from '@oblik/core';
import type { Camera } from './camera';
import type { RGBA, SceneChanges } from './scene/types';

/** Lo que se dibuja encima del documento, en espacio de pantalla (grosor constante). */
export interface Overlay {
  /** Contornos de la selección: polígonos en coordenadas de la página. */
  readonly selection: readonly (readonly Vec2[])[];
  readonly color: RGBA;
}

export const EMPTY_OVERLAY: Overlay = { selection: [], color: { r: 0, g: 0, b: 0, a: 0 } };

export interface RasterRequest {
  readonly page: NodeId;
  /** Parte de la página a rasterizar, en coordenadas de la página. */
  readonly rect: Rect;
  /** Píxeles por unidad del documento (por defecto 1). */
  readonly scale?: number;
  /** Pintar el fondo de la página (por defecto sí); si no, queda transparente. */
  readonly background?: boolean;
}

/** Imagen rasterizada: RGBA de 8 bits sin premultiplicar, fila por fila. */
export interface RasterImage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

export interface FrameStats {
  /** Tiempo de CPU para dibujar y enviar el cuadro, en milisegundos. */
  readonly drawMs: number;
  /** Nodos de la página que tocaban la vista. */
  readonly visible: number;
}

export type RenderBackend = 'webgl' | 'cpu';

/**
 * Interfaz del render (docs/arquitectura.md §4.5). El editor solo habla con esto; el
 * backend (hoy CanvasKit) traduce la escena neutral a su motor.
 */
export interface Renderer {
  /** Backend en uso, o `undefined` si todavía no se conectó a un lienzo. */
  readonly backend: RenderBackend | undefined;
  attach(canvas: HTMLCanvasElement | OffscreenCanvas): void;
  /** Tamaño de la vista en píxeles CSS y densidad de píxeles de la pantalla. */
  resize(width: number, height: number, pixelRatio: number): void;
  setPage(page: NodeId): void;
  setCamera(camera: Camera): void;
  setOverlay(overlay: Overlay): void;
  /** Avisa qué cambió en la escena desde el último cuadro. */
  update(changes: SceneChanges): void;
  /** Dibuja ya, si hay algo pendiente. Normalmente lo llama el propio bucle de cuadro. */
  frame(): FrameStats | undefined;
  rasterize(request: RasterRequest): RasterImage;
  dispose(): void;
}

/**
 * Contorno de un nodo en la página: las cuatro esquinas de su caja local transformadas
 * (un nodo rotado da un contorno rotado). `undefined` si el nodo no tiene caja o ya no
 * existe (la sesión avisa un cambio antes de quitar lo borrado de la selección).
 */
export function outlineOf(doc: DocumentStore, id: NodeId): Vec2[] | undefined {
  if (!doc.has(id)) return undefined;
  const box = doc.localBounds(id);
  if (!box) return undefined;
  const transform = doc.worldTransform(id);
  return rectCorners(box).map((corner) => applyToPoint(transform, corner));
}
