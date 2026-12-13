# ADR 0066: Lapicera, resaltador, sellos y reacciones

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## Contexto

Hito W5 del [plan de la Pizarra](../informes/plan-pizarra.md): dibujar a mano alzada, marcar, borrar, votar con sellos y reaccionar en vivo, como en FigJam.

## Decisión

**Sin tipos de capa nuevos.** Los trazos y los sellos son capas que ya existen, marcadas en `pluginData` bajo la clave `oblicua.pizarra`. El formato no cambia.

**Lapicera y resaltador** (paquete de vectores, `createFreehand`):

- Lo dibujado se simplifica (Ramer–Douglas–Peucker, con tolerancia de ¾ px de pantalla) y se suaviza (Catmull-Rom llevada a Bézier) en un **vector común**: se edita, se exporta y se colabora como cualquier vector. Sin relleno, con punta y unión redondas. Un clic sin moverse deja un punto.
- El resaltador es más ancho, con el trazo al 45 % y mezcla _multiply_, como un marcador sobre papel.
- Marca: `trazo: marker | highlighter`.

**Borrador:** borra los trazos de la lapicera y del resaltador que toca, nada más. Recorre el tramo entre un movimiento y el siguiente de a medio radio (8 px de pantalla), así un movimiento rápido no saltea trazos. Cada pasada es un solo paso del historial.

**Sellos** (`createStamp`): un grupo con un círculo de color de 44 px (borde blanco y sombra) y el ícono blanco, puesto donde se hace clic, con el nombre de quien lo puso en la capa. Marca: `sello` y `autor`. Ocho sellos: me gusta, me encanta, listo, no, pregunta, idea, genial y festejo.

- Los íconos son los de **Lucide** (licencia ISC, ya era dependencia), guardados como trazados SVG. Se descartaron los emojis: la fuente de emojis a color no se dibujaba bien en el lienzo (CanvasKit) y además cambia de un sistema a otro. Así el sello se ve igual en el lienzo, en la interfaz y en las exportaciones.

**Reacciones:** con la herramienta Sello, **Mayús+clic** lanza el sello elegido como reacción: sube y se desvanece en 1,8 s. No se guarda: viaja por la presencia (`reaction`: id, sello y punto) y la ven quienes miran esa página, con el nombre de quien la lanzó. Del otro lado solo se aceptan los ocho sellos.

**En el editor:**

- **Lapicera** (M) y **Sello** (E) están en el modo Pizarra, y siguen elegidas después de usarlas. La Pluma deja la barra de la Pizarra (sigue en Diseño).
- Sus opciones aparecen **a la vista** debajo de la barra flotante, como las formas. En la Lapicera: lapicera, resaltador o borrador, cuatro colores (otros cuatro para el resaltador) y tres grosores. En el Sello: los ocho sellos y la ayuda "Mayús+clic: reacción".

## Consecuencias

- Un sello no se pega a la nota: si se mueve la nota, el sello queda donde estaba.
- El borrador borra trazos enteros, no pedazos.
- No hay votaciones con conteo: eso es W7.
- Las reacciones necesitan un documento compartido para que las vean los demás; sin compartir, solo las ve quien las lanza.
