# ADR 0003: Monorepo con pnpm, TypeScript 7, Biome, Vitest y Playwright

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.1 y §6

## Contexto

Necesitamos paquetes separados con límites claros, un único lugar para correr todo y herramientas rápidas y gratuitas.

## Decisión

Monorepo con pnpm 12 (workspaces) y Node 26 LTS. TypeScript 7 (compilador nativo) para tipos; cada paquete expone su código fuente (`exports: ./src/index.ts`) y tiene su propio `tsconfig`. Biome 2 para lint y formato. Vitest 5 con un proyecto por paquete. Playwright para E2E en Chromium, Firefox y WebKit. Los scripts de `tools/` son TypeScript que Node ejecuta directamente. Se respeta la protección de pnpm contra versiones recién publicadas: si una versión es de hace horas, se fija la anterior (por eso `loro-crdt` está en 1.19.1 y no en 1.20.0).

## Consecuencias

- No hay paso de build entre paquetes internos: Vite y Vitest consumen el código fuente.
- Para publicar `@oblicua-canvas/format` en npm hará falta un build propio (se resuelve en H1 o cuando se publique).
- Turborepo queda afuera hasta que los tiempos de CI lo justifiquen.
