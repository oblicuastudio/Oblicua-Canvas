# ADR 0059: Historial de versiones con puntos guardados

- **Estado:** Aceptada
- **Fecha:** 2026-12-11

## Contexto

El historial de versiones es la tercera función P1 del [informe de Figma](../informes/investigacion-figma.md). En Figma hay guardados automáticos y versiones con nombre (Ctrl/⌘+Alt+S). Desde el historial se ve cualquier versión, se restaura o se duplica.

Loro ya guarda toda la historia del documento. Una versión no necesita una copia del contenido: alcanza con sus *frontiers* (el punto de la historia).

## Decisión

- **Un punto de versión** es `{ id, name, description?, createdAt, author?, auto?, frontiers }`. Vive en el mismo documento Loro, en un mapa propio (`versions`), fuera del árbol y del historial de deshacer, como los comentarios. Así viaja por el mismo camino que el diseño (guardado local, pestañas, servidor) y lo ve toda la gente del archivo. `VersionStore` en `@oblicua-canvas/sync` lo maneja.
- **Ver una versión:** `doc.forkAt(frontiers)` y `fileFromLoro`. La ventana del historial dibuja cada página de ese archivo con el mismo motor del lienzo, después de cargar sus fuentes e imágenes.
- **Restaurar:** primero se guarda un punto automático con lo de ahora ("Antes de restaurar «…»"). Después `doc.revertTo(frontiers)` crea un cambio nuevo que deja el diseño como estaba. La historia no se pierde.
  - `revertTo` vuelve todo el documento, así que después se reponen la lista de versiones y los comentarios como estaban.
  - El árbol cambió sin pasar por la sesión: `LoroBackend.reconcileFromLoro()` lo vuelve a leer como un cambio ajeno. Restaurar no es un paso de deshacer; se vuelve con el punto guardado antes.
- **Duplicar** una versión abre una copia como documento nuevo, "Nombre (versión)".
- **Guardados automáticos:** con el primer cambio propio después de 30 minutos sin puntos (como Figma), se guarda uno con el estado de **justo antes** de ese cambio (`save({ at })`). Restaurarlo devuelve lo que había antes de esa tanda de trabajo.
- **En el editor:**
  - Archivo → "Guardar en el historial de versiones…" (Ctrl/⌘+Alt+S, nombre y descripción) y "Ver el historial de versiones". También están en las acciones rápidas y en la ayuda de atajos.
  - La ventana muestra la versión actual arriba y los puntos debajo: los con nombre resaltados, los automáticos atenuados.
  - Al elegir uno se ve su vista previa por página, con "Restaurar esta versión" (pide confirmación) y "Duplicar como archivo nuevo". Desde el menú de cada punto se le pone nombre o se lo quita del historial.
- **Solo lectura:** con un enlace para ver, el historial se mira y se duplica, pero no se guarda ni se restaura.
- **Formato:** no cambia. Los puntos son parte del documento vivo, no del archivo `.ocanvas` (el `.fig` de Figma tampoco lleva el historial). Duplicar un archivo desde el Inicio copia el documento Loro entero, con su historial.

## Consecuencias

- El historial crece con el documento. Loro comprime bien la historia, pero un documento editado durante meses pesa más que su contenido. Si hace falta, se podrá compactar la historia vieja y quitar los puntos que queden fuera.
- La vista previa dibuja la página entera en una imagen. No se puede hacer zoom ni elegir capas, como en el lienzo de Figma. Abrir la versión en el lienzo, en solo lectura, queda para más adelante.
- Si dos personas restauran a la vez, Loro mezcla los dos cambios. El resultado puede no ser exactamente ninguna de las dos versiones, pero las dos quedan en el historial.
