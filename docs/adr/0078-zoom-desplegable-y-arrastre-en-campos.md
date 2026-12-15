# ADR 0078: Zoom que se despliega y arrastre en todos los campos numéricos

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

Dos pedidos del equipo después del ADR 0077:

- El zoom, que quedó como un porcentaje chico en la barra de abajo, tiene que **desplegarse con − y +** al tocarlo.
- Al elegir, por ejemplo, el **radio**, arrastrar para agrandarlo o achicarlo no hacía nada: solo la posición, el tamaño y la rotación se podían arrastrar.

## Decisión

- **Zoom:** el porcentaje solo; un clic lo despliega en la misma barra con **alejar, el porcentaje (que abre el menú completo), acercar y ver todo**. Se pliega al tocar afuera o con Esc.
- **Arrastrar la etiqueta de cualquier campo numérico** (la "R" del radio, el grosor del trazo, los márgenes, la tipografía, los efectos…) cambia el valor, como en Figma (de a 1 por píxel; con Mayús, de a 10). Los campos que no tenían arrastre propio usan su cambio de siempre, y todo el arrastre queda como **un solo paso del historial**: la sesión suma `setMergeScope(clave)`, que mientras está activo fusiona los pasos seguidos que no traen su propia clave.

## Consecuencias

- Un arrastre con una pausa de más de un segundo queda en dos pasos del historial (la ventana de fusión de siempre).
- Los campos sin etiqueta visible todavía no se pueden arrastrar.
