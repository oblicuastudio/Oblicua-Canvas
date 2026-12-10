/**
 * Tipos de la captura de páginas web (H37, ADR 0053). Sin nada de Node: `http.ts` los usa y lo
 * comparte la versión para Cloudflare Workers, que no captura.
 */

export interface WebCaptureRequest {
  /** Dirección de la página (http o https). */
  readonly url: string;
  /** Ancho de la ventana en píxeles CSS (de `WEB_CAPTURE_WIDTH.min` a `.max`). */
  readonly width: number;
}

/** Una imagen bajada por el servidor; las capas la citan por su posición en `images`. */
export interface WebCaptureImage {
  readonly mime: string;
  /** Bytes en base64. */
  readonly data: string;
}

/**
 * Resultado: el árbol que arma el extractor dentro de la página (cajas, textos, imágenes y
 * vectores en coordenadas de la página) y las imágenes. `@oblicua-canvas/import-web` lo
 * convierte en capas.
 */
export interface WebCaptureResult {
  readonly url: string;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly background: unknown;
  readonly nodes: unknown[];
  readonly images: WebCaptureImage[];
}

export type WebCapture = (request: WebCaptureRequest) => Promise<WebCaptureResult>;

export const WEB_CAPTURE_WIDTH = { min: 320, max: 2560 } as const;

/** Error que se le puede mostrar a la persona, con el estado HTTP que corresponde. */
export class WebCaptureError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'WebCaptureError';
  }
}
