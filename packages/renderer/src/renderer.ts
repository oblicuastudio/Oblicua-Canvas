import {
  applyToPoint,
  type DocumentStore,
  type Matrix,
  type NodeId,
  type Rect,
  rectCorners,
  type Vec2,
} from '@oblicua-canvas/core';
import type { PathCommand } from '@oblicua-canvas/vector';
import type { Camera } from './camera';
import type { RGBA, SceneChanges } from './scene/types';

/** Texto del overlay (nombre de un marco, una medida), en píxeles de pantalla. */
export interface OverlayLabel {
  /** Punto de anclaje, en coordenadas de la página. */
  readonly at: Vec2;
  readonly text: string;
  readonly color: RGBA;
  /** Fondo redondeado detrás del texto (las medidas lo llevan). */
  readonly background?: RGBA | undefined;
  /** `bottom-left`: el texto queda arriba del punto, empezando en él; `center`: centrado. */
  readonly anchor: 'bottom-left' | 'center';
  /** Ancho máximo en pantalla; lo que no entra se corta con "…". */
  readonly maxWidth?: number | undefined;
}

/** Medida de una distancia: una línea con su valor en el medio. */
export interface OverlayMeasure {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly text: string;
}

/** Edición de un vector (pluma o puntos), en coordenadas de la página. */
export interface OverlayVectorEdit {
  /** Contorno del vector que se edita. */
  readonly outline: readonly PathCommand[];
  readonly vertices: readonly { readonly point: Vec2; readonly selected: boolean }[];
  /** Manijas: de su punto al extremo de la tangente. */
  readonly handles: readonly { readonly from: Vec2; readonly to: Vec2 }[];
  /** Lo que agregaría el próximo clic de la pluma. */
  readonly preview?: readonly PathCommand[] | undefined;
  /** Punto marcado bajo el puntero (por ejemplo, el primero, para cerrar la forma). */
  readonly highlight?: Vec2 | undefined;
}

/** Conectores de la Pizarra (ADR 0065), en coordenadas de la página. */
export interface OverlayConnectors {
  /** Líneas de los conectores elegidos o bajo el puntero, resaltadas. */
  readonly paths: readonly (readonly Vec2[])[];
  /** Puntos de anclaje del objeto bajo el puntero (el medio de cada lado). */
  readonly anchors: readonly Vec2[];
  /** El anclaje al que se pegaría ahora. */
  readonly active?: Vec2 | undefined;
  /** Extremos del conector elegido, para arrastrarlos. */
  readonly endpoints: readonly Vec2[];
}

/** Una guía de un marco: columnas o filas (bandas rellenas) o una cuadrícula (líneas). */
export interface OverlayLayoutGuide {
  /** Del marco a la página. */
  readonly toPage: Matrix;
  /** Caja del marco: lo que queda afuera no se dibuja. */
  readonly width: number;
  readonly height: number;
  readonly color: RGBA;
  /** En las coordenadas del marco. */
  readonly rects: readonly Rect[];
  readonly x: readonly number[];
  readonly y: readonly number[];
}

/** Tamaño de letra de las etiquetas del overlay, en píxeles CSS. */
export const LABEL_FONT_SIZE = 11;

/**
 * Lo que se dibuja encima del documento: ayudas de edición con grosor constante en
 * pantalla. Las posiciones están en coordenadas de la página.
 */
export interface Overlay {
  /** Contornos de los nodos seleccionados. */
  readonly selection: readonly (readonly Vec2[])[];
  /** Color de la selección, las manijas y el rectángulo de selección. */
  readonly color: RGBA;
  /** Contorno del nodo bajo el puntero. */
  readonly hover?: readonly Vec2[] | undefined;
  /** Marco de la selección (polígono de cuatro esquinas) sobre el que van las manijas. */
  readonly frame?: readonly Vec2[] | undefined;
  /** Centros de las manijas de redimensionar. */
  readonly handles?: readonly Vec2[] | undefined;
  /** Rectángulo de selección mientras se arrastra. */
  readonly marquee?: Rect | undefined;
  /** Guías inteligentes: segmentos con una marca en cada extremo. */
  readonly guides?: readonly (readonly [Vec2, Vec2])[] | undefined;
  readonly guideColor?: RGBA | undefined;
  /** Guías de la página (reglas): líneas de lado a lado de la vista, sin marcas. */
  readonly pageGuides?: readonly (readonly [Vec2, Vec2])[] | undefined;
  readonly pageGuideColor?: RGBA | undefined;
  /** Textos sueltos: los nombres de los marcos de primer nivel. */
  readonly labels?: readonly OverlayLabel[] | undefined;
  /** Distancias de las guías inteligentes (con el color de las guías). */
  readonly measures?: readonly OverlayMeasure[] | undefined;
  /** Texto en edición: la selección (polígonos rellenos, translúcidos). */
  readonly textSelection?: readonly (readonly Vec2[])[] | undefined;
  /** Texto en edición: el cursor. */
  readonly caret?: readonly [Vec2, Vec2] | undefined;
  /** Texto en edición: lo que se compone con un IME, subrayado. */
  readonly composition?: readonly (readonly [Vec2, Vec2])[] | undefined;
  /** Vector en edición: contorno, puntos, manijas y la vista previa de la pluma. */
  readonly vectorEdit?: OverlayVectorEdit | undefined;
  /** Conectores: líneas resaltadas, anclajes y extremos. */
  readonly connectors?: OverlayConnectors | undefined;
  /** Guías de los marcos (ADR 0092), debajo de las demás ayudas. */
  readonly layoutGuides?: readonly OverlayLayoutGuide[] | undefined;
  /** Espacios de un auto-layout: las zonas activas (translúcidas) y las manijas. */
  readonly spacing?:
    | {
        readonly zones: readonly (readonly Vec2[])[];
        readonly handles: readonly (readonly [Vec2, Vec2])[];
      }
    | undefined;
}

export const EMPTY_OVERLAY: Overlay = { selection: [], color: { r: 0, g: 0, b: 0, a: 0 } };

/** Lado de una manija, en píxeles de pantalla. */
export const HANDLE_SIZE = 8;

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

/** Cómo se ve el documento en el editor (H35, ADR 0051). No cambia el documento ni lo exportado. */
export interface ViewOptions {
  /** Modo contornos: cada capa como una línea fina, sin rellenos, efectos ni recortes. */
  readonly outlines?: boolean | undefined;
  /** Vista previa de píxeles: el documento a 1 píxel por unidad, ampliado sin suavizar. */
  readonly pixelPreview?: boolean | undefined;
  /** Grilla de píxeles, desde `PIXEL_GRID_ZOOM`. */
  readonly pixelGrid?: boolean | undefined;
  /** Color del lienzo en lugar del fondo de la página (el modo Pizarra lo pone claro). */
  readonly canvasColor?: RGBA | undefined;
  /** Grilla de puntos sobre el fondo, como la de una pizarra. */
  readonly dots?: boolean | undefined;
}

/** Zoom desde el que se ve la grilla de píxeles (800 %, como Figma). */
export const PIXEL_GRID_ZOOM = 8;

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
  setViewOptions(options: ViewOptions): void;
  /** Avisa qué cambió en la escena desde el último cuadro. */
  update(changes: SceneChanges): void;
  /** Dibuja ya, si hay algo pendiente. Normalmente lo llama el propio bucle de cuadro. */
  frame(): FrameStats | undefined;
  rasterize(request: RasterRequest): RasterImage;
  /** Solo esos nodos (con sus hijos), sin fondo: exportar capas. `undefined` si no dibujan nada. */
  rasterizeNodes(ids: readonly NodeId[], scale?: number): RasterImage | undefined;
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
