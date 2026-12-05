# ADR 0004: Modelo en `core` con comandos, transacciones y parches

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2

## Contexto

Historial, colaboración, plugins y tests necesitan un único camino para modificar el documento.

## Decisión

Todo cambio pasa por un comando que abre una transacción y produce parches (`create`, `delete`, `set` por propiedad de primer nivel, `move`). El historial guarda parches inversos y es local a cada persona. Deshacer no pisa trabajo ajeno: un parche inverso se aplica solo si el valor actual sigue siendo el que puso esa persona. `core` no conoce el DOM, el render ni el CRDT: define puertos (`DocBackend`, `LayoutEngine`, `GeometryProvider`).

## Consecuencias

- Plugins, atajos e IA futura usan la misma API que las herramientas.
- Las fusiones son por propiedad completa (por ejemplo, todo el arreglo `fills`), igual que en Figma.
- El texto es un valor atómico en la Fase 1; puede pasar a texto CRDT en la Fase 3.
