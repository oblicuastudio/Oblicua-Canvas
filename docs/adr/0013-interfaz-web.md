# ADR 0013: Interfaz: React, React Aria, Lingui y sistema de diseño propio

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.13

## Contexto

La interfaz tiene que ser accesible, estar en español con soporte para otros idiomas y tener identidad propia.

## Decisión

React 19 + Vite 8. El estado del documento vive en `core`; el estado solo de interfaz, en Zustand.

`@oblicua-canvas/ui` usa React Aria Components y clases globales con prefijo `ob-` (no CSS Modules: con `noUncheckedIndexedAccess` sus clases quedan tipadas como `string | undefined`). El paquete no contiene textos: la app le pasa las etiquetas ya traducidas.

Lingui 6 con mensajes ICU y macros compiladas de forma nativa (`macroTransform`), sin Babel en el build de la app. Español como idioma fuente, después portugués de Brasil e inglés. Los textos de la interfaz usan español neutro latinoamericano (tuteo) para todo el público hispanohablante.

Atajos de herramientas estándar de la industria (V, F, R, O, P, T, H) para no romper la memoria muscular.

## Consecuencias

- Los catálogos se verifican en CI (`pnpm check:i18n`): un texto nuevo sin extraer rompe el build.
- La identidad visual se documenta en `docs/identidad-visual.md`.
