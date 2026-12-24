# ADR 0092: Guías de los marcos (formato 1.13)

- **Estado:** Aceptada
- **Fecha:** 2026-12-24

## Contexto

Figma tiene guías de columnas, filas y cuadrícula en cada marco para diseñar alineado. Era el pendiente del ADR 0090 y cambia el formato; el equipo lo aprobó el 2026-12-24.

## Decisión

**Formato 1.13:** marcos, componentes, conjuntos e instancias pueden tener `layoutGuides`, una lista de guías. No es el auto-layout: no acomodan a los hijos ni se exportan.

- `columns` y `rows`: `count`, `gutter`, `margin`, `alignment` (repartidas, o con tamaño fijo desde un lado, al centro o desde el otro) y `size`.
- `grid`: una cuadrícula de `size` píxeles.
- Todas llevan `color` y `visible`.

**En el editor:**

- La sección **Guías** del panel. El "+" agrega las columnas que van con el ancho del marco: 4 en un teléfono, 8 en una tablet y 12 en una computadora. El segundo agrega una cuadrícula de 8.
- **Las capas se ajustan a las guías** del marco que está bajo el puntero, al crear, mover y redimensionar. En un marco girado se ven, pero no ajustan.
- **Mayús+G** las muestra o las oculta en todo el archivo (también en Ver, en las acciones rápidas y en el ojo de la sección). Es de cada persona: no cambia el documento. Ocultas, tampoco ajustan.
- Se dibujan con las ayudas de edición, encima del diseño: no salen en exportaciones, miniaturas, el prototipo ni las capturas del MCP. Una cuadrícula de menos de 4 px en pantalla no se dibuja.

**Cambios de formato con el archivo abierto en vivo:** una pestaña con una versión anterior recibía una propiedad que no conoce, fallaba y dejaba de recibir cambios hasta recargar. Ahora la deja guardada en Loro y aplica el resto. Sirve **desde esta versión**: las pestañas abiertas antes del 2026-12-24 todavía tienen que recargarse.

## Consecuencias

- Los archivos anteriores se abren igual. Uno con guías se abre en una versión anterior con un aviso y sin perderlas.
- Medido con 2.000 capas, guías en todos los marcos y el procesador cuatro veces más lento: mover la vista sigue a 60 cuadros por segundo.
- Pendientes: guardar guías como estilo y vincularlas a variables, como en Figma.
