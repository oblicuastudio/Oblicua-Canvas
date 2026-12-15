# ADR 0077: Imágenes livianas en memoria y zoom simple

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

El equipo notó que el editor "anda con mucho lag" en computadoras comunes al importar trabajo. Se midió:

- Abrir un archivo de 10.000 capas sigue tardando menos de 2 s: no era eso.
- Con **6 fotos de 4000 × 3000**, moverse por el lienzo daba **34 ms por cuadro** (lo normal es 16), con tareas que trababan **entre 70 y 350 ms**, y el motor llegaba a **361 MB** de memoria. Cada imagen se guardaba decodificada a resolución completa (48 MB una foto así) y se volvía a muestrear en cada cuadro.

Además, el equipo pidió el zoom más chico y simple: la barra con alejar, porcentaje, acercar y ver todo le resultaba incómoda.

## Decisión

- **Imágenes a 2048 px como máximo en memoria** (`MAX_IMAGE_SIDE`, como hacen otros editores): al decodificar, las más grandes se achican una vez, con buen filtrado y mipmaps, y se libera la original. El dibujo compensa la escala, así que la imagen ocupa lo mismo. El tamaño "real" (`sizeOf`) sigue siendo el original y el archivo conserva los bytes originales.
- **Sin desenfoque detrás de la barra flotante**: fondo opaco. El desenfoque sobre el lienzo se recalcula en cada cuadro y en compus sin placa de video cuesta.
- **El zoom es solo el porcentaje, al final de la barra de herramientas de abajo**; un clic abre el menú de siempre (acercar, alejar, 100 %, ver todo, ver la selección). Ya no hay una barra de zoom aparte ni cambia de lugar en ventanas angostas.
- La medición de fps (`pnpm bench:fps`) vuelve a abrir el editor con `?editor` (desde el Inicio entraba a la pantalla de inicio).

## Consecuencias

- Con las mismas 6 fotos: **16,7 ms por cuadro (60 fps) y ninguna traba larga** al moverse.
- Las exportaciones en PNG y PDF de una foto más grande que 2048 px salen con esa resolución como máximo; el SVG embebe los bytes originales.
