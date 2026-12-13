# ADR 0064: Formas con texto

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## Contexto

Las formas con texto son la segunda pieza de la Pizarra (hito W3 del [plan de la Pizarra](../informes/plan-pizarra.md)): con ellas se arman diagramas de flujo. El equipo aprobó el formato 1.12 con un tipo de capa propio para ellas el 2026-12-12.

## Decisión

**Formato 1.12:** nodo `shapeWithText`, con las propiedades comunes de escena, `size`, rellenos y trazos, y además `shape`: una de ocho formas, `square`, `ellipse`, `diamond`, `triangle`, `parallelogram`, `cylinder`, `cloud` o `arrow`.

Su hijo es **un texto que maneja el editor**, como en las notas ([ADR 0063](0063-notas-adhesivas.md)): reusa todo lo del texto sin tocar el motor. Una forma solo acepta textos como hijos.

**Núcleo:**

- `createShapeWithText` crea la forma de 160 × 160, violeta pastel con borde oscuro de 2 px, con su texto de 18 px centrado.
- `setShapeKind` cambia la forma sin tocar el texto, y `setShapeFill` el relleno (blanco o uno de los siete pastel de las notas).
- `shapeTextArea` dice dónde entra el texto en cada forma (la parte de adentro: más angosta en el rombo, abajo en el triángulo, entre las tapas en el cilindro…).
- `fitShapesWithText` acomoda las formas tocadas en cada cambio: el texto del ancho de esa parte y centrado en ella; si lo escrito no entra, la forma crece en alto. Como en FigJam, no se achica sola. Corre antes y después de medir los textos, como la de las notas.

**Render:** el cuadrado (con esquinas de 6 px) y la elipse usan las formas propias del render; las demás son trazados (`whiteboard-shapes.ts`). La nube son nueve bultos llevados a la caja; el cilindro suma el borde de la tapa al contorno. Las exportaciones a SVG y PDF las dibujan igual porque leen la misma geometría.

**En el editor, como en FigJam:**

- La herramienta **Forma con texto** está en el modo Pizarra. Con ella elegida, las **ocho formas aparecen a la vista** debajo de la barra flotante (sin desplegables); la elegida es la que se dibuja.
- En la Pizarra, **R** dibuja un cuadrado y **O** un círculo. En Diseño siguen siendo el rectángulo y la elipse.
- Un clic crea la forma centrada en el puntero; arrastrando, del tamaño dibujado. Queda lista para escribir.
- **Doble clic** sobre una forma (o Enter con la forma elegida) escribe en ella. Al terminar queda elegida la forma, y su texto no se borra aunque quede vacío.
- Sobre las formas elegidas aparece una **barra contextual** con las ocho formas y los ocho rellenos a la vista.

**Barras contextuales (también la de las notas):**

- Se esconden mientras se dibuja o se arrastra: si no, la barra aparecía bajo el puntero y se quedaba con el "soltar".
- Se corren para no quedar debajo de las tarjetas flotantes y, si no entran en la parte libre del lienzo, pasan a dos filas.
- La barra de herramientas sigue el orden de cada modo, así la Forma queda al lado de la Nota.

## Consecuencias

- No hay tamaño de letra, negrita ni alineación en la barra contextual; siguen en el panel de Propiedades.
- El trazo es fijo (2 px oscuro) desde la barra; se puede cambiar en Propiedades.
- Las formas no se achican solas al borrar texto; se pueden achicar a mano hasta donde entre lo escrito.
- Las exportaciones a código tratan la forma como una caja con su texto.
- En las pruebas de punta a punta, el aviso de WebKit "ResizeObserver loop completed with undelivered notifications" (al animar el ancho de la barra flotante) ya no cuenta como error: no lo es.
