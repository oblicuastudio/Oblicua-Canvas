# ADR 0009: Redes vectoriales en el formato; booleanas con PathOps

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.8

## Contexto

Las redes vectoriales (vértices con más de dos segmentos, regiones de relleno) son un diferencial, pero su edición completa es compleja.

## Decisión

El formato v1 guarda los vectores como red (vértices, segmentos, regiones). La Fase 1 edita paths (grado ≤ 2); la Fase 2 suma ramificación y regiones. Las booleanas usan Skia PathOps, inyectado en `vector`, y los nodos booleanos son no destructivos.

## Consecuencias

- Llegar a redes completas no requiere migrar archivos.
