# ADR 0007: CanvasKit sobre WebGL2; WebGPU como investigación

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.5

## Contexto

Necesitamos un rasterizador completo (paths, gradientes, filtros, texto con HarfBuzz, booleanas) que funcione en todos los navegadores de escritorio y también en Node para tests y exportación.

## Decisión

El render de lanzamiento es CanvasKit (Skia, BSD-3) sobre WebGL2, detrás de una interfaz `Renderer` que recibe una escena neutral sin tipos de Skia. WebGPU es una línea de investigación en 2027 (Vello o CanvasKit con Graphite), porque CanvasKit no publica build WebGPU y Linux todavía no tiene WebGPU estable.

## Consecuencias

- El WASM de CanvasKit pesa 2,17 MiB con brotli en su build por defecto (ADR 0015).
- Cambiar de backend implica reescribir la traducción de la escena, no el editor.
