# ADR 0090: Auto-layout, grilla y alineamientos como en Figma

- **Estado:** Aceptada
- **Fecha:** 2026-12-24

## Contexto

El equipo pidió que el auto-layout funcionara como el de Figma. Se encontraron errores en el cálculo y diferencias de comportamiento:

- un texto que llenaba el ancho no se volvía a medir: quedaba cortado o encimado;
- un grupo o una capa girada ocupaban 0 y se encimaban con lo de al lado;
- llenar un marco que se ajusta a su contenido aplastaba la capa a 0;
- agregarlo siempre apilaba en vertical con espacio 10, en el orden de las capas: desarmaba el diseño;
- las flechas no hacían nada, y lo que se soltaba desde afuera iba siempre al final.

## Decisión

**Cálculo:**

- Después de acomodar, se vuelven a medir los textos que cambiaron de ancho y se acomoda otra vez.
- Grupos y capas giradas ocupan la caja que se ve.
- "Llenar" y "Ajustar" no dependen uno del otro en el mismo eje: al elegir uno, el otro pasa a fijo. Estirar a mano algo que llenaba lo deja fijo.

**Agregar (Mayús+A):** la dirección, el orden, el espacio, los márgenes y la alineación salen de dónde están las capas.

- **Una pantalla entera** se divide cortando por los espacios vacíos: secciones, filas y columnas, cada una con su auto-layout. Lo encimado va en un grupo, y los fondos quedan en posición absoluta. Lo que está fuera del flujo conserva su lugar adelante o atrás; si queda intercalado entre capas encimadas, va con ellas en un grupo. **En las 13 pantallas de las plantillas no se mueve ni se tapa ninguna capa** (hay una prueba que lo cuida).
- Una selección común se envuelve en un marco, como en Figma. Un rectángulo con un texto encima pasa a ser un botón que crece con lo escrito.

**Uso:** las flechas cambian el orden (en una grilla, también de fila); lo que se suelta entra donde está el puntero, también en grillas y con varias filas. Fijo, ajustar y llenar son íconos a la vista. Con el espacio repartido, el campo dice "Auto".

**Grilla:** cantidad de columnas y filas con un número, y alineación dentro de cada celda (usa `primaryAlign` y `counterAlign`, que ya existían; el CSS exportado la incluye).

**Alinear:** los botones se apagan cuando no harían nada (una capa sola en la página, o los hijos de un auto-layout). Lo que estaba en píxeles enteros sigue en píxeles enteros. **Ordenar** (Tidy up) deja lo elegido en una fila, una columna o una grilla pareja.

## Consecuencias

- El formato de archivo no cambia.
- Arrastrar el espacio y los márgenes sobre el lienzo llegó con el [ADR 0091](0091-espacios-en-el-lienzo.md). Pendientes: el espacio negativo, la alineación por línea base y las **guías de columnas** de los marcos (estas dos últimas y los márgenes negativos piden cambiar el formato).
- Una grilla vieja que tuviera guardada otra alineación la empieza a respetar.
