# ADR 0076: Panel de Recursos

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

El diseño nuevo del editor (ADR 0075) tiene, a la izquierda, pestañas **Capas** y **Recursos**: un lugar para sumar cosas al lienzo con un clic (formas, íconos, textos, imágenes, colores de la marca, IA), como el panel de elementos de Canva, para que el editor sea fácil también para quien no es diseñador.

## Decisión

- **La tarjeta de la izquierda tiene pestañas Capas y Recursos.** Con Recursos se ensancha 72 px para su columna de secciones. Se sigue llamando "Capas" para los lectores de pantalla.
- **Secciones**, en una columna de íconos con su nombre:
  - **Elementos:** formas (rectángulo, elipse, estrella, polígono, línea y marco) y **íconos de Lucide** (licencia ISC, la misma biblioteca de la interfaz), con un buscador que entiende también palabras en castellano ("casa", "carrito"). Los íconos se insertan como vectores de 48 px con trazo, en el color que se lee sobre lo que tienen detrás.
  - **Texto:** Título, Subtítulo, Cuerpo y Leyenda, y los estilos de texto del archivo.
  - **Subidos:** las imágenes que ya usa el archivo, para volver a colocarlas, y "Subir imágenes".
  - **Marca:** los estilos de color y las variables de color del archivo. Un clic rellena lo elegido (con el estilo aplicado o la variable vinculada).
  - **IA:** abre OBLICUA AI.
- **Un clic coloca el recurso en el centro de la vista**, dentro del marco elegido si hay uno (como al pegar).
- **Fotos de stock: no por ahora.** Necesitan un proveedor (Unsplash, Pexels u otro), con sus términos, su clave y la atribución: es un recurso externo y se aprueba aparte.

## Consecuencias

- Todavía no se puede arrastrar un recurso al lienzo; se coloca con un clic.
- El importador de SVG no hereda el trazo del `<svg>` ni sus transformaciones; para los íconos se escalan los trazados y se les pone el trazo antes de crearlos.
