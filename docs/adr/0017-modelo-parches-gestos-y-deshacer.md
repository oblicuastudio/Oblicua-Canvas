# ADR 0017: Detalles del modelo: parches, gestos y deshacer colaborativo

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2; amplía ADR 0004

## Contexto

ADR 0004 fijó que todo cambio pasa por comandos que producen parches. Al implementar `core` (hito H1) hubo que precisar cómo se comportan los parches, los arrastres y el deshacer cuando varias personas editan a la vez.

## Decisión

**Parches**

- `move` recibe la posición final contada **después** de quitar el nodo de su lugar. Así cada movimiento tiene un inverso exacto.
- `delete` elimina el subárbol completo. Su inverso recrea cada nodo en preorden y en su posición original.
- `set` reemplaza el valor completo de una propiedad de primer nivel y se valida contra el esquema del formato al aplicarse, también cuando viene de otra persona.
- Un parche que no cambia nada no se registra ni se emite.
- El documento valida todo antes de modificar: un parche inválido no deja cambios a medias.

**Documento en memoria**

- Mapa plano de nodos. Los objetos de nodo nunca se modifican en el lugar (cada cambio crea uno nuevo), así parches, historial y sincronización los comparten sin copiar.
- Cada nodo tiene una versión, y hay una versión global, para que el render invalide sus cachés.
- La transformación global y la caja envolvente se calculan bajo demanda y se guardan en caché. Un cambio invalida el subárbol afectado y las cajas de sus ancestros. Los tests verifican que la caché coincida siempre con un cálculo desde cero.

**Gestos** (arrastrar, redimensionar)

- En cada paso se revierte el paso anterior y se vuelve a ejecutar el comando desde el estado inicial. Al terminar queda **un solo** paso en el historial.
- Cada paso emite un cambio con `transient: true`, que también recibe la sincronización, para que otras personas vean el arrastre en vivo. Al terminar se emite un cambio con `transient: false`.
- Mientras dura un gesto no se pueden ejecutar otros comandos ni deshacer.

**Deshacer en colaboración: "deshacer no pisa trabajo ajeno"**

- El historial es de cada persona; los cambios remotos nunca entran en él.
- Al deshacer o rehacer se omite cada parche que choca con un cambio posterior de otra persona:
  - una propiedad que otra persona cambió después;
  - un nodo que otra persona movió a otro contenedor;
  - un nodo o un contenedor que ya no existen.
- Las expectativas se actualizan a medida que se aplica, así funcionan también los pasos fusionados (`mergeKey`).

**Reglas del documento**

- Al terminar cada cambio local, los grupos que quedan vacíos se eliminan (también los que un deshacer recrea sin poder devolverles sus hijos, caso encontrado por los tests de propiedades).
- Si un cambio remoto deja un grupo vacío (dos cambios concurrentes), cada sesión lo repara con un cambio local `model.repair` que se sincroniza.
- El documento siempre tiene al menos una página.

**Textos de la interfaz**

- `core` no tiene textos. El historial guarda el `id` del comando y la interfaz lo traduce ("Deshacer: Mover").

## Consecuencias

- Tests de propiedades con secuencias aleatorias de comandos verifican tres cosas: que las reglas se cumplen siempre, que deshacer todo vuelve exactamente al principio y que dos personas conectadas terminan con el mismo documento.
- Si un comando falla, no deja cambios a medias, ni pasos en el historial, ni eventos.
- Con concurrencia real (H2) puede aparecer otro caso que no se puede reparar localmente: dos personas que eliminan a la vez las dos únicas páginas. Se resuelve en `sync`.
