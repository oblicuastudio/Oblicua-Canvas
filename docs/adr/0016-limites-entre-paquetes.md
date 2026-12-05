# ADR 0016: Límites entre paquetes verificados en CI

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §3.2

## Contexto

La arquitectura depende de que `core` no conozca el DOM ni el render, y de que el grafo de dependencias no tenga atajos.

## Decisión

`pnpm check:boundaries` (script propio en `tools/`, en lugar de dependency-cruiser) verifica: dependencias internas permitidas por paquete, imports internos declarados, imports relativos que no salgan del paquete y que los paquetes sin DOM no incluyan `DOM` en su `tsconfig`. Biome además exige declarar toda dependencia importada.

## Consecuencias

- Un paquete nuevo necesita su regla en `tools/lib/boundaries.ts`, o el chequeo falla.
- `sync` usa la lib `WebWorker` (IndexedDB, BroadcastChannel, WebSocket) y no `DOM`.
