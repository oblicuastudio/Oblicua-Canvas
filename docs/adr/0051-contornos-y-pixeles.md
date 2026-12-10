# ADR 0051: Modo contornos, vista previa de píxeles y grilla de píxeles

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** ADR 0048 (acciones rápidas), [investigación de Figma](../informes/investigacion-figma.md) §5 (P1, punto 5)

## Contexto

Figma tiene tres formas de mirar un diseño que Oblicua Canvas no tenía:

- el **modo contornos**, para encontrar capas tapadas, recortadas o invisibles;
- la **vista previa de píxeles**, que muestra cómo queda el diseño a 1x;
- la **grilla de píxeles** al acercarse mucho, para alinear al píxel.

No cambian el documento ni lo que se exporta: son opciones de la vista.

## Decisión

**El render recibe opciones de vista** (`ViewOptions` en `@oblicua-canvas/renderer`, con `setViewOptions`). Viven en el estado de la vista del editor, por pestaña. No se guardan en el documento.

**Modo contornos** (Ctrl/⌘+Y, como en Figma):

- cada capa se dibuja como una línea de un píxel de pantalla a cualquier zoom, sin rellenos, trazos, efectos ni opacidad;
- los textos conservan su forma, pintados del color de la línea;
- no hay máscaras ni recortes: se ve también lo que un marco o una máscara esconden, y los hijos de las operaciones booleanas;
- el color de la línea es claro sobre páginas oscuras y oscuro sobre páginas claras;
- se dibuja directo, sin la grabación de la página quieta (`Picture`), que es la versión normal.

**Rehacer** queda solo en Ctrl/⌘+Mayús+Z, como en Figma, porque Ctrl/⌘+Y pasa a ser el modo contornos. Quien usaba Ctrl+Y para rehacer lo nota; el diálogo de atajos y las acciones rápidas muestran el cambio.

**Vista previa de píxeles** (menú Ver o acciones rápidas, sin atajo, como en Figma): con zoom mayor al 100 %, la parte visible se dibuja en una superficie aparte a un píxel por unidad del documento y se amplía sin suavizar (`FilterMode.Nearest`). Hasta el 100 % no cambia nada. La superficie intermedia tiene como máximo 4096 px de lado.

**Grilla de píxeles** (Mayús+'): desde el 800 % (`PIXEL_GRID_ZOOM`), una línea por cada unidad del documento, alineada a los píxeles de la pantalla y por debajo de las ayudas de edición.

**Exportar no cambia:** `drawNodes` (PNG, código, miniaturas) y `rasterize` dibujan siempre normal, aunque el editor esté en modo contornos.

**Menú Ver** en la barra superior, junto a Plugins: reglas, contornos, vista previa de píxeles y grilla de píxeles como opciones que se marcan y dejan el menú abierto, más los comandos de zoom con sus atajos.

## Consecuencias

- En modo contornos con miles de nodos se pierde la grabación de la página quieta. Las líneas finas son baratas, pero si un benchmark lo pide se puede grabar una segunda `Picture` en contornos.
- La vista previa de píxeles redibuja la parte visible en cada cuadro mientras está activa.

## Pruebas

- `packages/renderer/test/view-options.test.ts`: el rectángulo relleno, en contornos, solo deja la línea del borde del color pedido; exportar después dibuja normal.
- `shortcuts.test.ts`: Ctrl/⌘+Y es contornos (ya no rehacer) y Mayús+' es la grilla.
- `e2e/view.spec.ts`: Ctrl/⌘+Y deja de pintar el relleno y lo vuelve a pintar; el menú Ver marca las opciones, y la vista previa de píxeles al 100 % dibuja igual.
