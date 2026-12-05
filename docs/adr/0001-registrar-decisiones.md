# ADR 0001: Registrar las decisiones de arquitectura en ADRs

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4

## Contexto

Somos tres personas construyendo un producto que va a vivir años. Las decisiones importantes (librerías, formato, límites entre paquetes) se olvidan o se discuten de nuevo si no quedan escritas junto al código.

## Decisión

Cada decisión de arquitectura se registra como un ADR numerado en `docs/adr/`, en español, con contexto, decisión y consecuencias. Un ADR aceptado no se edita: si la decisión cambia, se escribe uno nuevo que lo reemplaza y el viejo pasa a estado "Reemplazada por ADR NNNN".

## Consecuencias

- El historial de decisiones queda versionado con el código y se revisa en los PR.
- Hay un costo chico de escritura por decisión; se compensa evitando debates repetidos.
