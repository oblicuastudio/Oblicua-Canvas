# ADR 0060: Secciones y estado de página

- **Estado:** Aceptada
- **Fecha:** 2026-12-11

## Contexto

Las secciones y el estado de página son la cuarta función P1 del [informe de Figma](../informes/investigacion-figma.md). En Figma, una sección es una zona con nombre del lienzo para ordenar marcos (un flujo, una versión, una parte del producto). Las páginas pueden marcarse en curso, para revisar, completas o archivadas, y una página llamada "---" sirve de separador.

El equipo aprobó (2026-12-09) estos cambios como agregados compatibles del formato 1.11.

## Decisión

**Formato 1.11:**

- Nodo `section`: propiedades comunes de escena, más `size`, rellenos y trazos. Contiene cualquier nodo de escena, también otras secciones. Va en la página o dentro de otra sección; un marco, una instancia, un grupo o una operación booleana no la aceptan (`CHILD_TYPES`). No recorta ni tiene auto-layout.
- `status` opcional en la página: `in-progress`, `review`, `done` o `archived`.
- Un separador es solo una página llamada con guiones (`---`), como en Figma: no hace falta un tipo nuevo.

**Núcleo (`@oblicua-canvas/core`):**

- `createSection` crea una sección. Lo que estaba en el mismo contenedor y queda entero adentro pasa a ser parte de ella, sin moverse (como al dibujarla en Figma).
- `wrapInSection` ("Crear sección") mete lo elegido en una sección con 80 de margen.
- `removeSections` ("Quitar la sección") deja el contenido donde estaba.
- Todo en un solo paso del historial.

**En el lienzo, como en Figma:**

- La herramienta **Sección** (Mayús+S) dibuja una sección. Se crea al soltar, con `createSection`.
- Una sección **no se elige con un clic en su fondo**: se elige por su nombre (una etiqueta arriba a la izquierda) o en Capas. Lo que tiene adentro se elige como si estuviera en la página: un clic en un marco de una sección elige el marco.
- Los marcos dentro de secciones muestran su nombre como los de primer nivel. Su fondo funciona como el de un marco de la página.
- Arrastrar desde el fondo de una sección hace un rectángulo de selección entre lo que tiene adentro. Desde afuera, una sección solo entra si el rectángulo la cubre entera.
- Lo que se suelta sobre una sección (sin un marco debajo) queda adentro. Una sección arrastrada solo entra en otra sección.
- La lista de páginas muestra el estado como una etiqueta de color. El clic derecho sobre una página permite elegir el estado, renombrar, convertir en separador y eliminar; el estado también está en las acciones rápidas, para el teclado (un botón dentro de la fila sería un control anidado). Las archivadas se ven atenuadas.

**Exportaciones:** una sección sale como una caja con sus hijos (como un marco sin recorte) en React, HTML y los demás destinos.

## Consecuencias

- Las secciones no tienen todavía "Listo para desarrollo" ni el modo de presentación de Figma. Eso es parte de P2.
- Archivos 1.11 con secciones se abren en una versión anterior del editor con el aviso `newer-version`, pero ese editor no sabe dibujarlas: las mostraría como capas desconocidas.
- El color de una sección nueva es un gris apenas más claro que el fondo de la página, pensado para el lienzo oscuro. Se cambia como cualquier relleno.
