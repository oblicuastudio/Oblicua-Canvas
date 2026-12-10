/**
 * Lo que devuelve la captura de una página (`POST /api/web/capturar` del servidor, H37,
 * ADR 0053). Coordenadas en píxeles CSS de la página entera; colores en sRGB de 0 a 1.
 */

export type Rgba = { r: number; g: number; b: number; a: number };
export type Matrix = [number, number, number, number, number, number];

/** Pintura de fondo ya traducida a la del formato, o una imagen de CSS (`url()`). */
export type CapturedPaint =
  | {
      type: 'linear-gradient' | 'radial-gradient';
      stops: { position: number; color: Rgba }[];
      transform: Matrix;
    }
  | { type: 'image-url'; index?: number }
  | { type: 'solid'; color: Rgba };

/** Giro de una capa (transform o rotate de CSS): su caja sin girar, centrada en `cx`, `cy`. */
export interface CapturedRotation {
  angle: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

interface Base {
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity?: number;
  rot?: CapturedRotation;
}

export interface CapturedBox extends Base {
  k: 'box';
  fills: CapturedPaint[];
  radius: number[];
  stroke?: { color: Rgba; width: number };
  sides?: ({ w: number; c: Rgba } | null | undefined)[];
  shadows: { inset: boolean; color: Rgba; x: number; y: number; blur: number; spread: number }[];
  blur?: number;
  backdrop?: number;
  /** Recorta su contenido (overflow distinto de visible). */
  clip?: boolean;
  /** Sección, encabezado, botón o enlace: un marco con nombre aunque no recorte. */
  group?: boolean;
  children: CapturedNode[];
}

export interface CapturedFont {
  family: string;
  size: number;
  weight: number;
  italic: boolean;
  lineHeight: number;
  letterSpacing: number;
  align: string;
  transform: string;
  decoration: string;
  color?: Rgba;
  /** Texto con `background-clip: text`: el degradado y la caja del elemento que lo pinta. */
  gradient?: { paints: CapturedPaint[]; box: { x: number; y: number; w: number; h: number } };
}

export interface CapturedText extends Base {
  k: 'text';
  lines: string[];
  /** Cada línea con su caja exacta, tal como la cortó el navegador. */
  perLine?: { text: string; x: number; y: number; w: number; h: number }[];
  font: CapturedFont;
}

export interface CapturedImage extends Base {
  k: 'image';
  /** `index` en `images` de la captura, si se pudo bajar. */
  source?: { index?: number };
  fit?: string;
  radius?: number[];
}

export interface CapturedVector extends Base {
  k: 'vector';
  shapes: {
    d: string;
    /** De las coordenadas del SVG a la página. */
    m: Matrix;
    fill?: Rgba;
    stroke?: Rgba;
    sw: number;
    cap: string;
    join: string;
    rule: 'nonzero' | 'evenodd';
  }[];
}

export type CapturedNode = CapturedBox | CapturedText | CapturedImage | CapturedVector;

export interface WebCapture {
  url: string;
  title: string;
  width: number;
  height: number;
  background?: Rgba | null;
  nodes: CapturedNode[];
  images: { mime: string; data: string }[];
}

/** Una imagen de la captura ya guardada como asset (clave SHA-256 y tamaño en píxeles). */
export interface ResolvedImage {
  key: string;
  width: number;
  height: number;
}
