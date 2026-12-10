# ADR 0052: Buscar y reemplazar

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** ADR 0024 (edición de texto y estilos por tramo), ADR 0048 (acciones rápidas), [investigación de Figma](../informes/investigacion-figma.md) §5 (P1, punto 2)

## Contexto

En Figma, Ctrl/⌘+F abre "Buscar y reemplazar": busca en los textos y en los nombres de las capas, recorre los resultados y reemplaza uno o todos. Oblicua Canvas no tenía forma de encontrar una capa por su contenido ni de corregir un texto repetido en muchas pantallas.

## Decisión

**En el núcleo** (`@oblicua-canvas/core`, `selection/find.ts`):

- `findText(doc, páginas, búsqueda, opciones)` devuelve las coincidencias en orden del documento, padres antes que hijos. Los textos se buscan por su contenido y las demás capas por su nombre.
- Opciones: distinguir mayúsculas (por defecto, no) y solo palabras completas. Una palabra completa no tiene letras, números ni `_` a los lados, también con tildes y ñ.
- Las coincidencias no se superponen ("aa" en "aaaa" da dos).
- `replaceMatches` reemplaza en **un solo paso del historial**, solo dentro de textos: los nombres de las capas no se tocan.
  - Cada reemplazo toma el estilo del primer carácter reemplazado, así una palabra en negrita sigue en negrita.
  - Los tramos de estilo de alrededor se corren.
  - Una coincidencia que ya no entra en el texto (porque cambió) se saltea.

**En el editor**, un panel flotante arriba del lienzo:

- Ctrl/⌘+F lo abre o vuelve a enfocar la búsqueda con el texto elegido. También se abre desde las acciones rápidas.
- Muestra "3 resultados" hasta elegir uno y después "1 de 3".
- Enter va a la siguiente coincidencia y Mayús+Enter a la anterior, también con los botones.
- Ir a una coincidencia la elige, cambia de página si hace falta y centra la vista si no se ve.
- Interruptores con íconos: distinguir mayúsculas, palabras completas y buscar en todas las páginas (por defecto, solo la actual).
- La flecha de la izquierda muestra "Reemplazar con…", con "Reemplazar" (Enter en ese campo) y "Reemplazar todo". La siguiente coincidencia ocupa el lugar de la reemplazada, y un aviso dice cuántas se reemplazaron.
- En solo lectura, se busca pero no se reemplaza.
- Esc cierra el panel y el foco vuelve al lienzo.
- Los resultados se recalculan con cada cambio del documento, también los que llegan de otras personas.

## Consecuencias

- No se resaltan las coincidencias en el lienzo: se ve la elegida (como selección). Resaltarlas todas queda para después.
- Buscar recorre la página entera en cada cambio mientras el panel está abierto. Con 10.000 capas es lineal y rápido, pero si un benchmark lo pide se puede indexar.
- Reemplazar en una copia de instancia agrega `characters` a sus overrides, como cualquier edición.

## Pruebas

- `selection/find.test.ts`: mayúsculas, palabras completas con tildes, sin superponerse, contenido y nombres, reemplazar todo conservando la negrita, sin tocar nombres, deshacer en un paso, coincidencias viejas.
- `e2e/find.spec.ts`: Ctrl/⌘+F, contar, recorrer con Enter y Mayús+Enter, distinguir mayúsculas, reemplazar todo con aviso, Esc y deshacer.
