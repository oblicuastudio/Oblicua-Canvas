# ADR 0050: Menú contextual (clic derecho)

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** ADR 0048 (acciones rápidas), ADR 0049 (seleccionar lo igual y propiedades)

## Contexto

En Figma, el clic derecho es la forma más común de llegar a las acciones de una capa. Oblicua Canvas no tenía menú contextual: el clic derecho no hacía nada en el lienzo y mostraba el menú del navegador en el panel de capas.

## Decisión

**Dónde se abre:**

- clic derecho en el lienzo o en una fila del panel de capas;
- con el teclado, la tecla de menú o Mayús+F10: se abre en el centro de la selección, o de la vista si no hay selección.

Mientras se escribe un texto en el lienzo queda el menú del navegador, por la ortografía y el portapapeles del texto.

**Qué elige, como en Figma:**

- si lo que está bajo el puntero no estaba elegido, lo elige; si ya estaba elegido, la selección no cambia;
- en el vacío, quita la selección;
- el nombre de un marco de primer nivel cuenta como el marco.

**Qué muestra.** Se arma con el registro de las acciones rápidas (`buildCommands`), así cada opción ejecuta lo mismo que su atajo y muestra ese atajo. Solo aparece lo que se puede usar ahora: "Desagrupar" si hay un grupo elegido, "Desacoplar instancia" si hay una instancia, "Quitar el auto-layout" si alguna capa lo tiene, y "Pegar aquí" y "Pegar propiedades" después de copiar.

- **Con selección:**
  - portapapeles: copiar, cortar, pegar aquí, copiar y pegar propiedades;
  - orden: traer al frente y mandar al fondo;
  - estructura: agrupar, desagrupar, auto-layout, aplanar, máscara, componente, desacoplar;
  - capa: ocultar, bloquear y renombrar;
  - selección: invertir y ver la selección;
  - exportar;
  - submenús "Seleccionar lo igual", "Seleccionar capa" (las capas bajo el puntero, de arriba hacia abajo) y "Plugins";
  - abrir las acciones rápidas.
- **En el vacío:** pegar aquí, seleccionar todo, ver todo, zoom al 100 %, reglas, atajos y acciones rápidas.

**"Pegar aquí"** centra lo copiado en el punto del clic derecho. Desde las acciones rápidas, que no tienen punto, pega como Ctrl/⌘+V. "Copiar" y "Cortar" del menú guardan lo copiado en la pestaña y, si el navegador lo permite, también en el portapapeles del sistema.

**Presentación.** Un `Popover` de React Aria anclado al punto del clic, con los estilos del menú Archivo. Se da vuelta si no entra y se desplaza si es más alto que la ventana.

## Consecuencias

- Las funciones nuevas que se registren en el catálogo pueden sumarse al menú agregando su id a un grupo.
- El panel de capas ya no muestra el menú del navegador.

## Pruebas

- `shortcuts.test.ts`: la tecla de menú y Mayús+F10.
- `e2e/context-menu.spec.ts`: el clic derecho elige la capa y no ofrece "Desagrupar" sin grupos; copiar y pegar aquí con deshacer; Mayús+F10 y elegir con el teclado; clic derecho en el panel de capas.
