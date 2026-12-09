# ADR 0011: Local-first: IndexedDB, File System Access y Loro Protocol

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.11

## Contexto

La app tiene que funcionar entera sin conexión y los archivos son de quien los crea.

## Decisión

Autoguardado del estado Loro en IndexedDB; abrir y guardar `.ocanvas` con File System Access en Chromium y descarga/subida en Firefox y Safari; PWA instalable. Entre pestañas, `BroadcastChannel`. En la Fase 3, servidor propio sobre Loro Protocol, desplegable en Cloudflare Durable Objects (plan gratuito) o autohospedado con SQLite.

## Consecuencias

- `sync` usa APIs de Worker y no del DOM, para poder correr en un Web Worker.
- La lógica del servidor va en una librería con adaptadores, sin atarse a un proveedor.
