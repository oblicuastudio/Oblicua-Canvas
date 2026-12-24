# ADR 0088: Nombrar capas con la IA y proyectos fijados

- **Estado:** Aceptada
- **Fecha:** 2026-12-24

## Contexto

Quedaban dos pendientes: renombrar capas con IA (ADR 0082) y elegir qué proyectos se ven en el costado del Inicio, que decía "Proyectos fijados" pero los mostraba todos.

## Decisión

**Nombrar capas**, en la ventana de OBLICUA AI, pestaña Textos:

- Toma solo las capas con nombre automático ("Marco 12", "Rectangle 3"), de lo elegido o de la página. No toca textos, notas, componentes, instancias, capas bloqueadas ni nombres puestos por alguien.
- A cada una la describe en una línea (tipo, tamaño, dónde está y los textos que tiene) y el modelo devuelve un nombre corto en el idioma de la interfaz. No se envía ninguna imagen.
- Muestra el antes y el después, y se aplica en un paso.
- **Usa el mismo cupo que los textos: los topes no cambian.** Medido con el modelo real: unos 6 neurons por pedido de 8 capas. Los textos de las capas se tratan como datos: el modelo ignoró uno que le daba órdenes.

**Proyectos fijados:** el menú de cada proyecto lo fija o lo quita del costado; en Proyectos siguen todos. Se guarda `pinned: false` solo en los que se quitan, así los que ya existían siguen fijados. Con la cuenta, viaja a los demás dispositivos.

## Consecuencias

- Hay que publicar primero el servidor: el editor nuevo le pide acciones (`nombrar-*`) que el anterior no conoce.
- Una pestaña vieja que guarde los proyectos vuelve a fijar los que se habían quitado.
