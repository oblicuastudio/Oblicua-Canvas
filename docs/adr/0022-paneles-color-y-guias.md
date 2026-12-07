# ADR 0022: Paneles, color, alinear y guías

- **Estado:** Aceptada
- **Fecha:** 2026-12-06
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §9 (H5) y §10 (decisión 7); amplía ADR 0013, 0014 y 0021

## Contexto

En el hito H5 los paneles dejan de ser provisorios: capas, páginas y propiedades completas, un selector de color, alinear y distribuir, y reglas con guías. El criterio de aceptación pide recorridos completos con el teclado, sin mouse, y una auditoría con axe sin violaciones graves.

## Decisión

**Excepción de licencia para axe.** `axe-core` y `@axe-core/playwright` (MPL-2.0) quedan aprobados **solo como dependencias de desarrollo** de `apps/web`: los usan las pruebas de punta a punta y no se incluyen en lo que se distribuye. Están registrados en `tools/license-exceptions.json` como `aprobada`. Esto cierra la decisión 7 de §10.

**Panel de capas.**

- Usa `Tree` de React Aria: árbol accesible con teclado y lector de pantalla, selección múltiple sincronizada con el lienzo, y arrastrar y soltar antes, después o adentro de un marco o grupo (`onMove`).
- Está virtualizado (`Virtualizer` con filas de 28 px). Solo se arman los hijos de lo desplegado, así un documento de 10.000 nodos no recorre todo el árbol en cada cambio.
- Al seleccionar algo en el lienzo, el árbol despliega sus contenedores.
- La lógica de soltar es pura (`layer-tree.ts`) y se traduce a `moveNodes`. Desde el teclado se reordena con Ctrl/⌘+[ y ].
- Se renombra con doble clic o F2.
- Ocultar y bloquear tienen un botón en cada fila, que aparece al pasar el puntero o al enfocar la fila. Desde el teclado, Ctrl/⌘+Mayús+H y Ctrl/⌘+Mayús+L.

**Páginas.** Están en un `ListBox`, en el que la selección sigue al foco: elegir una página la muestra en el lienzo.

- Se agregan con el botón "+".
- Se renombran con doble clic o F2.
- Se eliminan con un botón; nunca la última.
- Se reordenan arrastrando.

**Panel de propiedades.**

- **Alinear y distribuir:** comandos `alignNodes` y `distributeNodes` en `core`. Con varios nodos se alinea a la caja que los envuelve; con uno, a su contenedor (en la página no hace nada). Distribuir pide tres nodos o más y no mueve los de los extremos.
- **Transformación:** X, Y, ancho, alto y rotación se aplican con `transformNodes` (ADR 0021), así ancho y alto cambian el tamaño y no la escala. La rotación lleva cada nodo al ángulo pedido alrededor de su propio centro (`nodes.rotate`).
- **Capa y estilo:** opacidad, modo de fusión (paso directo solo en marcos y grupos), recortar el contenido, radios (uno solo o por esquina), rellenos y trazos (pinturas, grosor, alineación, extremos, uniones y guiones).
- **Varios nodos a la vez:** donde los valores difieren se muestra "Mixto", y editar aplica a todos.
- **Campos numéricos:** se escriben, se cambian con las flechas, o se arrastra su etiqueta. Arrastrar la etiqueta es un gesto (un solo paso del historial). Los cambios seguidos de un mismo control se funden con `mergeKey`.
- **Sin selección:** el panel muestra el color de fondo de la página.

**Selector de color.**

- Usa `ColorArea` y `ColorSlider` de React Aria (en HSB, accesibles con teclado), con campos HEX y OKLCH convertidos con `culori`.
- Los colores fuera de la gama sRGB se llevan a ella bajando el croma en OKLCH. Los que ya están adentro se convierten tal cual, así un HEX vuelve exacto.
- Los gradientes se editan en el panel: tipo, paradas (agregar, quitar, color y posición), opacidad y fusión. Las manijas sobre el lienzo para ubicarlos quedan para más adelante.

**Guías en el formato.** Cada página tiene un campo `guides: [{ axis: "x" | "y", offset }]`, por defecto `[]`. Es un agregado compatible: un lector anterior lo ignora y lo conserva. Así las guías se guardan, se sincronizan entre personas y se deshacen como cualquier cambio.

**Reglas y guías.**

- Las reglas (Mayús+R) son interfaz, no documento: se dibujan con un `<canvas>` 2D y la tipografía de la interfaz. Por eso ya pueden mostrar números, y marcan la caja de la selección.
- Arrastrar desde una regla crea una guía: la de arriba, horizontal; la de la izquierda, vertical.
- Una guía se toma en el lienzo con la herramienta Mover. Soltada sobre una regla o fuera de la vista, se borra.
- Las guías caen en píxeles enteros. Lo que se mueve, se redimensiona o se crea se ajusta a ellas como a los objetos.
- Se dibujan en el overlay del renderer, en celeste, centradas en el píxel para que se vean nítidas.

**Atajos nuevos** (los lista el diálogo de atajos):

| Acción                            | Teclas                              |
| --------------------------------- | ----------------------------------- |
| Agrupar y desagrupar              | Ctrl/⌘+G, Ctrl/⌘+Mayús+G            |
| Traer adelante y mandar atrás     | Ctrl/⌘+] y [                        |
| Traer al frente y mandar al fondo | Ctrl/⌘+Mayús+] y [                  |
| Ocultar o mostrar                 | Ctrl/⌘+Mayús+H                      |
| Bloquear o desbloquear            | Ctrl/⌘+Mayús+L                      |
| Renombrar                         | F2 (también en la lista de páginas) |
| Alinear                           | Alt+A, H, D, W, V y S               |
| Distribuir                        | Alt+Mayús+H y V                     |
| Mostrar u ocultar las reglas      | Mayús+R                             |

Las letras de alinear se leen por tecla física: en Mac, Alt cambia el carácter.

**Accesibilidad verificada.**

- Hay E2E solo con teclado para páginas, capas, propiedades, color y alinear.
- axe no encuentra violaciones graves ni críticas en el editor, el editor de color y el diálogo de atajos.
- Para cumplir WCAG 2.5.3, el nombre accesible de los botones de color empieza con el texto que muestran (`#D9D9D9, editar Relleno 1`).

## Consecuencias

- Firefox se cuelga cuando axe calcula los nombres accesibles de la barra superior: es un error del navegador. La auditoría de la página completa corre en Chromium y WebKit, que analizan el mismo DOM. La del editor de color y la del diálogo corren en los tres navegadores.
- Crear y mover guías solo se puede con el puntero. Una forma de hacerlo con teclado queda pendiente.
- Las manijas de gradiente sobre el lienzo y los números de distancia de las guías inteligentes siguen pendientes (H6 o después).
- Los botones de ocultar y bloquear de cada fila solo se ven al pasar el puntero o con el foco del teclado en la fila, como en Figma. Los atajos cubren a quien no usa el puntero.
