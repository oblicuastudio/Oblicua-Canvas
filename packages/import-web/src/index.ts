/**
 * @oblicua-canvas/import-web
 *
 * Importar páginas web (H37, ADR 0053): convierte lo que captura el servidor (`POST
 * /api/web/capturar`) en capas de Oblicua Canvas, listas para pegar con `pasteNodes`.
 */

export { type ConvertOptions, captureToPayload, frameName } from './convert';
export type * from './types';
