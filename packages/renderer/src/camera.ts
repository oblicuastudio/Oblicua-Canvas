import type { Matrix, Rect, Vec2 } from '@oblicua-canvas/core';

/**
 * Cámara del lienzo: qué punto de la página está en la esquina superior izquierda de la
 * vista y cuántos píxeles de pantalla (CSS) ocupa una unidad del documento.
 * Es estado de la interfaz: no forma parte del documento ni se sincroniza.
 */
export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** Tamaño de la vista en píxeles CSS. */
export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export const MIN_ZOOM = 0.01;
/** Lado libre mínimo, en píxeles, para encuadrar entre los paneles. */
const MIN_FREE = 240;
export const MAX_ZOOM = 256;
export const DEFAULT_CAMERA: Camera = { x: 0, y: 0, zoom: 1 };

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToPage(camera: Camera, point: Vec2): Vec2 {
  return { x: camera.x + point.x / camera.zoom, y: camera.y + point.y / camera.zoom };
}

export function pageToScreen(camera: Camera, point: Vec2): Vec2 {
  return { x: (point.x - camera.x) * camera.zoom, y: (point.y - camera.y) * camera.zoom };
}

/** Matriz de la página a los píxeles físicos del lienzo. */
export function viewMatrix(camera: Camera, pixelRatio = 1): Matrix {
  const scale = camera.zoom * pixelRatio;
  return [scale, 0, 0, scale, -camera.x * scale, -camera.y * scale];
}

/** Parte de la página que se ve, en coordenadas de la página. */
export function visibleRect(camera: Camera, viewport: Viewport): Rect {
  return {
    x: camera.x,
    y: camera.y,
    width: viewport.width / camera.zoom,
    height: viewport.height / camera.zoom,
  };
}

/** Cambia el zoom dejando fijo el punto de la página que está bajo `anchor` (en pantalla). */
export function zoomAt(camera: Camera, anchor: Vec2, zoom: number): Camera {
  const next = clampZoom(zoom);
  const fixed = screenToPage(camera, anchor);
  return { x: fixed.x - anchor.x / next, y: fixed.y - anchor.y / next, zoom: next };
}

export function zoomBy(camera: Camera, anchor: Vec2, factor: number): Camera {
  return zoomAt(camera, anchor, camera.zoom * factor);
}

/** Desplaza la vista: el contenido se mueve `dx`, `dy` píxeles de pantalla. */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom };
}

export interface FitOptions {
  /** Margen alrededor, en píxeles de pantalla. */
  padding?: number;
  /** Zoom máximo (por defecto 100 %: ajustar algo chico no lo agranda). */
  maxZoom?: number;
  /** Lo que tapan los paneles flotantes, en píxeles de pantalla: se encuadra en el resto. */
  insets?: { left: number; right: number; top: number; bottom: number };
}

/** Cámara que muestra el rectángulo entero y centrado. */
export function fitRect(rect: Rect, viewport: Viewport, options: FitOptions = {}): Camera {
  const maxZoom = options.maxZoom ?? 1;
  let { left = 0, right = 0, top = 0, bottom = 0 } = options.insets ?? {};
  // En una ventana angosta los paneles tapan casi todo: se encuadra en el lienzo entero, porque
  // en lo poco que queda libre el contenido sería un punto.
  if (viewport.width - left - right < MIN_FREE) left = right = 0;
  if (viewport.height - top - bottom < MIN_FREE) top = bottom = 0;
  const padding = Math.min(
    options.padding ?? 48,
    (viewport.width - left - right) / 6,
    (viewport.height - top - bottom) / 6,
  );
  const areaWidth = Math.max(1, viewport.width - left - right);
  const areaHeight = Math.max(1, viewport.height - top - bottom);
  const availableWidth = Math.max(1, areaWidth - padding * 2);
  const availableHeight = Math.max(1, areaHeight - padding * 2);
  const candidates = [maxZoom];
  if (rect.width > 0) candidates.push(availableWidth / rect.width);
  if (rect.height > 0) candidates.push(availableHeight / rect.height);
  const zoom = clampZoom(Math.min(...candidates));
  // El centro del rectángulo va al centro de lo que queda libre.
  return {
    x: rect.x + rect.width / 2 - (left + areaWidth / 2) / zoom,
    y: rect.y + rect.height / 2 - (top + areaHeight / 2) / zoom,
    zoom,
  };
}

/** Cámara con el punto de la página en el centro de la vista. */
export function centerOn(point: Vec2, viewport: Viewport, zoom: number): Camera {
  const next = clampZoom(zoom);
  return {
    x: point.x - viewport.width / 2 / next,
    y: point.y - viewport.height / 2 / next,
    zoom: next,
  };
}

/**
 * Siguiente nivel de zoom para acercar (`1`) o alejar (`-1`) con el teclado: potencias de
 * dos (…, 25 %, 50 %, 100 %, 200 %, …). Desde un zoom intermedio va a la más cercana.
 */
export function zoomStep(zoom: number, direction: 1 | -1): number {
  const exponent = Math.log2(zoom);
  const target = direction === 1 ? Math.floor(exponent + 1e-9) + 1 : Math.ceil(exponent - 1e-9) - 1;
  return clampZoom(2 ** target);
}
