# ADR 0012: Tauri 2 para escritorio, validado con un spike

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.12

## Contexto

Tauri genera binarios chicos con el webview del sistema, pero WebKitGTK en Linux tiene problemas conocidos con WebGL.

## Decisión

La app de escritorio usa Tauri 2. En H10 se hace un spike con CanvasKit en Windows, macOS y Linux antes de invertir más. Si Linux no rinde, se evalúa Electron o el backend CEF de Tauri solo para Linux.

## Consecuencias

- El escritorio no bloquea la Fase 1: la web es la plataforma principal.
