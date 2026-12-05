# ADR 0005: Loro como CRDT, detrás del puerto `DocBackend`

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.3

## Contexto

El problema central de la colaboración en un editor de diseño es el árbol de capas: dos personas que mueven nodos a la vez pueden crear ciclos o duplicados. Además prometemos trabajo offline real, con fusiones después de semanas sin conexión.

## Decisión

Se usa Loro (`loro-crdt`, MIT): `LoroTree` para la jerarquía (movimiento concurrente seguro) y un `LoroMap` por nodo para las propiedades. `sync` implementa `DocBackend`; `core` nunca importa Loro. Versión fijada: 1.19.1.

## Consecuencias

- El WASM de Loro pesa 0,93 MiB con brotli (ver ADR 0015).
- El ecosistema es más chico que el de Yjs: el servidor de sync lo escribimos nosotros sobre Loro Protocol.
- Se agregan tests de convergencia con pares aleatorios (H2) porque el árbol movible tuvo errores de convergencia corregidos en 2026.
- Plan B: un adaptador Yjs con padre + índice fraccionario y reparación de ciclos.
