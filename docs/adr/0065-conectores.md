# ADR 0065: Conectores

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## Contexto

Los conectores unen las piezas de la Pizarra para armar diagramas de flujo (hito W4 del [plan de la Pizarra](../informes/plan-pizarra.md)). El equipo aprobó el formato 1.12 con un tipo de capa propio para ellos el 2026-12-12.

## Decisión

**Formato 1.12:** nodo `connector`, con las propiedades comunes de escena, `size`, rellenos y trazos, y además:

- `start` y `end`: cada extremo con `node` (el objeto al que se pega, o nada si es un punto suelto), `side` (`auto`, `top`, `right`, `bottom` o `left`) y `position` (el punto, en el espacio del contenedor del conector);
- `lineType`: `straight`, `elbowed` (por defecto) o `curved`;
- `startCap` y `endCap`: `none`, `arrow`, `triangle` o `circle` (por defecto, sin punta al inicio y flecha al final);
- `points` y `textBox`: el camino y el lugar del texto, que calcula el editor.

Su hijo opcional es **el texto del medio**.

**Núcleo:**

- `fitConnectors` corre al final de cada cambio (después del auto-layout) y al abrir un documento. Recalcula los conectores tocados y los pegados a algo que cambió (el objeto o cualquiera de sus contenedores): los extremos van al medio del lado elegido, o del que mira al otro extremo (`auto`); el camino, la caja del conector y el texto, centrado en el medio del camino. Así el render, las exportaciones y la colaboración solo leen el resultado.
- El ruteo es simple, sin esquivar objetos: recto (dos puntos), en codo (tramos horizontales y verticales que salen y entran por los lados) y curvo (una Bézier que sale y entra por los lados).
- Si se borra un objeto, su extremo queda suelto donde estaba.
- `createConnector`, `setConnectorStyle` y `addConnectorLabel`, y `createConnected` para el "+".

**Render:** la línea es una polilínea con los codos redondeados (radio 10) o la curva aplanada, cortada detrás del texto. La flecha se traza; el triángulo y el círculo se rellenan con el color de la línea. Un conector se toma con 5 px de margen.

**En el editor, como en FigJam:**

- La herramienta **Conector** (X) está en el modo Pizarra. Al pasar sobre un objeto aparecen sus **cuatro anclajes**; se arrastra desde un objeto (o un punto) hasta otro. Cerca de un anclaje se pega a ese lado; si no, al que mira al otro extremo. Un clic sin arrastrar no crea nada.
- Un conector elegido se resalta por su línea y muestra sus **dos extremos**: se arrastran para pegarlos a otro objeto o dejarlos sueltos. No tiene caja ni manijas.
- **Doble clic** sobre un conector escribe su texto; si queda vacío, se borra.
- Una **barra contextual** cambia el tipo de línea y las puntas de cada extremo, a la vista.
- Con una nota o forma elegida aparece un **"+" en cada lado**: crea al lado una igual (vacía), unida con un conector, y la deja lista para escribir.

## Consecuencias

- El codo no esquiva otros objetos; puede pasar por encima de alguno. Un ruteo mejor queda para después.
- Arrastrar la línea de un conector no lo mueve: lo mandan sus extremos.
- Los anclajes usan la caja del objeto: en un objeto rotado, el anclaje queda en el borde de su caja.
- Las exportaciones a código no dibujan conectores todavía; SVG y PDF sí.
