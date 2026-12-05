# ADR 0002: TypeScript estricto; Rust solo cuando un benchmark lo pida

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.1

## Contexto

Figma y Penpot tienen núcleos en C++ y Rust. Nosotros somos tres y necesitamos iterar rápido. Las partes que exigen rendimiento nativo (rasterizado, CRDT, layout) ya existen como WASM maduro.

## Decisión

Todo el código propio se escribe en TypeScript con `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` y `erasableSyntaxOnly`. Se escribe Rust/WASM propio solo cuando un benchmark demuestre que un módulo de TS no alcanza el presupuesto.

## Consecuencias

- La Fase 1 no requiere instalar Rust ni herramientas de C++.
- `erasableSyntaxOnly` prohíbe `enum` y `namespace`: se usan uniones de literales y módulos.
- Hay que cuidar las asignaciones de memoria en los caminos críticos de `core` y del render.
