# ADR 0010: Plugins en QuickJS-WASM con UI en iframe aislado

- **Estado:** Propuesta (se confirma con un spike al iniciar la Fase 4)
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.10

## Contexto

Los plugins ejecutan código de terceros. Figma pasó de un sandbox en el mismo motor a QuickJS compilado a WASM después de un fallo de seguridad. Penpot usa SES.

## Decisión

La API de plugins es una fachada versionada sobre comandos. La lógica corre en QuickJS-WASM con presupuesto de ejecución y límites de memoria; la UI, en un iframe de origen nulo con CSP.

## Consecuencias

- Lo que hace un plugin queda en el historial y se sincroniza sin trabajo extra.
- La decisión final del runtime se toma con un spike; la forma de la API ya queda fijada por ADR 0004.
