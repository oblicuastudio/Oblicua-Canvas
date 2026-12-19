# ADR 0084: Arrastrar recursos al lienzo

- **Estado:** Aceptada
- **Fecha:** 2026-12-19

## Contexto

Un clic en un recurso lo ponía en el centro de la vista. El equipo pidió poder arrastrarlos, como en Figma y Canva. Además, con un marco elegido que no estuviera en el origen, el clic colocaba las formas y los textos corridos.

## Decisión

- **Formas, íconos (también los de Iconify), textos e imágenes subidas se arrastran** y entran con su centro donde se sueltan, dentro del marco que haya debajo.
- Una copia del recurso sigue al puntero. Esc cancela y soltar fuera del lienzo no hace nada. Un arrastre no cuenta como clic.
- Se hace con eventos de puntero (`resources/drag.tsx`) y no con el arrastre nativo del navegador, que no funciona en botones en Firefox.
- Con un dedo no se arrastra, para poder desplazar la lista: un toque coloca, como antes. Con el teclado, Enter.
- El lugar se calcula en coordenadas de la página y se pasa a las del contenedor, así también quedó bien el clic dentro de un marco corrido.
