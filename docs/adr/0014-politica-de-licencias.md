# ADR 0014: Política de licencias verificada en CI

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §7

## Contexto

Solo se aceptan dependencias con licencias permisivas.

## Decisión

`pnpm check:licenses` revisa todo el árbol de dependencias contra una lista permitida (MIT, Apache-2.0, BSD, ISC, 0BSD, Zlib, Unicode, BSL-1.0, BlueOak, CC0, Python-2.0; OFL-1.1 solo para fuentes). Todo lo demás falla, salvo que figure en `tools/license-exceptions.json` con su motivo y estado.

## Consecuencias

- Hoy hay tres excepciones pendientes de aprobación, todas herramientas de build que no se distribuyen: `lightningcss` y sus binarios (MPL-2.0, minificador de CSS de Vite 8) y `caniuse-lite` (CC-BY-4.0, datos que usa Babel).
- Falta generar `THIRD_PARTY_NOTICES` desde el bundle real; se hace antes del primer release público.
