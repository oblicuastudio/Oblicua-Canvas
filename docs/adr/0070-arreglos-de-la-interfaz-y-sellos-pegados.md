# ADR 0070: Arreglos de la interfaz y sellos pegados

- **Estado:** Aceptada
- **Fecha:** 2026-12-13

## Contexto

Antes de P2 quedaban arreglos de la revisión de la interfaz del 2026-12-11 y pendientes chicos de la Pizarra. Ninguno cambia el formato.

## Decisión

- **Secciones:** una sección nueva va **detrás** de lo que queda a medias adentro (la más baja entre esas capas), así no lo tapa, como en Figma. En una página de Pizarra sale **blanca** (en Diseño sigue el gris oscuro).
- **Texto y línea nuevos legibles:** su color es el que se lee sobre lo que tienen detrás: el relleno sólido del marco o sección que los contiene o, sobre la página, el lienzo (claro en la Pizarra). Negro sobre claro, blanco sobre oscuro. Antes, el texto nuevo salía negro sobre el lienzo oscuro.
- **Formas de Diseño:** suman **línea** (L), **polígono** y **estrella**. En la barra van en **un solo botón**, el de la última forma usada (como el menú de formas de Figma). Elegido desde la barra, muestra a la vista rectángulo, línea, elipse, polígono, estrella e **imagen** (colocar una imagen); con los atajos no se muestra, para no tapar el lienzo. La línea va del punto de partida al puntero; con Mayús, de a 45°.
- **OBLICUA AI:** ya no hay un botón suelto sobre el lienzo (desde el ADR 0062 está en la barra flotante); se borró su CSS viejo.
- **Inicio:** con archivos, el banner se achica (menos aire, titular más chico, sin el párrafo de ayuda) para que "Tus archivos" se vea sin bajar, como en Figma. La primera vez queda como estaba.
- **Sellos pegados:** un sello que se pone sobre una nota o forma queda pegado a ella (`pluginData`: `sobre`, `dx` y `dy`). La regla `followStamps` del núcleo, al final de cada cambio, lo mueve con la pieza (también si se mueve algo que la contiene). Si se mueve el sello solo y sigue sobre la pieza, guarda su lugar nuevo; si queda lejos, o si la pieza se borra, se despega. Los sellos de las plantillas también quedan pegados.

## Consecuencias

- El codo de los conectores sigue sin esquivar objetos.
- Para volver a ver la tira de formas después de usar un atajo, hay que elegir otra forma desde la barra (un clic en el botón ya elegido no la abre).
