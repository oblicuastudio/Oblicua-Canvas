# ADR 0015: Presupuesto de carga inicial del editor web

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §5

## Contexto

Los módulos WASM son la mayor parte de la primera carga. Medido en H0 (`pnpm measure:wasm`), comprimido con brotli: CanvasKit 0.42 (build por defecto) 2,17 MiB; Loro 1.19 0,93 MiB; Taffy 0,16 MiB. La app en H0 pesa 119 KiB.

## Decisión

Presupuesto con brotli: app (JS + CSS + HTML) ≤ 600 KiB, WASM ≤ 3.400 KiB, total ≤ 4.096 KiB. `pnpm check:size` lo controla en CI contra `tools/budgets.json`. Taffy se carga en diferido, solo cuando un documento usa auto-layout.

## Consecuencias

- Con el presupuesto completo y una conexión de 10 Mbit/s, la primera visita tarda unos 3,4 s en descargar todo; las siguientes salen de la caché de la PWA.
- Para que esa espera no se sienta, la interfaz tiene que mostrarse antes de que termine de bajar el WASM, y CanvasKit y Loro se descargan en paralelo (a implementar en H2 y H3).
- Subir el presupuesto requiere un ADR nuevo.

## Actualización (2026-12-08): qué se mide

`pnpm check:size` sumaba todos los `.js` del build, también los que se piden con `import()` y se bajan recién cuando hacen falta. Así no medía la carga inicial que este ADR presupuesta, y desde H17 (exportación PDF con pdf-lib y fontkit) daba 730 KiB contra 600.

Desde ahora:

- **Mide la carga inicial:** lo que pide `index.html` y lo que esos módulos importan de forma estática.
- **Lo que va en diferido se informa aparte, sin presupuesto:** PDF, idiomas, sync, el catálogo de fuentes.
- **El PDF se carga recién al exportar en PDF** (`@oblicua-canvas/export/pdf`, con `import()`).

Con eso, la app inicial pesa 368 KiB (61 %), el total con WASM 3.714 KiB (91 %) y lo que va en diferido 381 KiB. Los números del presupuesto no cambian.
