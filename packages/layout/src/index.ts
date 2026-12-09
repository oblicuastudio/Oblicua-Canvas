/**
 * @oblicua-canvas/layout
 *
 * Motor de auto-layout: Taffy vía WASM detrás de la interfaz `LayoutEngine` de `@oblicua-canvas/core`
 * (docs/arquitectura.md §4.7, ADR 0008 y 0033). Las constraints de los marcos sin auto-layout
 * las aplica el núcleo al redimensionar.
 */
export { loadLayoutEngine, TaffyLayoutEngine } from './taffy';
