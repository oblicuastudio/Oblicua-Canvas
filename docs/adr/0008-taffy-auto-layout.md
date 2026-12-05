# ADR 0008: Taffy para el auto-layout

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.7

## Contexto

"Diseño = código" exige que el auto-layout se comporte como el CSS que exportamos, y Grid es necesario para estar a la par de los editores actuales.

## Decisión

Se usa Taffy (Flexbox, Grid y Block; se testea contra Chrome) vía `taffy-layout` (bindings WASM comunitarios, MIT), detrás de la interfaz `LayoutEngine`. El formato guarda un modelo propio con semántica de diseñador (hug, fill, fixed) que un adaptador traduce. Los resultados del layout se escriben en el documento.

## Consecuencias

- Si los bindings comunitarios se abandonan, se hace fork o se generan bindings propios con wasm-bindgen.
- Yoga queda como respaldo detrás de la misma interfaz.
