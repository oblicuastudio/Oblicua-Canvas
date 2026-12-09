# ADR 0006: Formato `.ocanvas`: ZIP con JSON documentado

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.4

## Contexto

Prometemos un formato abierto que cualquiera pueda leer desde código, sin inflar los archivos con imágenes en base64.

## Decisión

`.ocanvas` es un ZIP con `mimetype`, `manifest.json`, `document.json` (árbol anidado), `assets/<sha256>.<ext>`, miniatura y, opcionalmente, el estado CRDT. `document.json` manda: si su hash no coincide con el estado CRDT, el estado se descarta. Existe una variante plana `.ocanvas.json`. El esquema se escribe en Zod 4 y se publica como JSON Schema por versión. Los campos desconocidos se conservan.

## Consecuencias

- `@oblicua-canvas/format` es el SDK público y no puede depender del editor.
- Cada cambio incompatible requiere una migración y una versión mayor del formato.
