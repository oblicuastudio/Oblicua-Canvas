# ADR 0021: Selección y transformación: herramientas, hit-testing, portapapeles y atajos

- **Estado:** Aceptada
- **Fecha:** 2026-12-06
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2 y §9 (H4); amplía ADR 0017 y 0020

## Contexto

En el hito H4 el lienzo dejó de ser solo de lectura: hay que elegir, mover, redimensionar, rotar y crear con el puntero y con el teclado, ajustar a guías, y copiar y pegar. Todo tiene que pasar por comandos y poder deshacerse.

## Decisión

**Dónde vive cada parte.**

| Parte                                                                                                                                    | Paquete                    |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Geometría para el hit-testing: punto dentro de un path, distancia al contorno, rectángulos redondeados y elipses                         | `@oblicua-canvas/vector`   |
| Hit-testing sobre la escena (`hitTest`): candidatos del índice `rbush`, después la geometría real en el espacio local de cada nodo       | `@oblicua-canvas/renderer` |
| Comandos `transformNodes` y `pasteNodes`, y las funciones `copyNodes`, `parseClipboard` y `clipboardBounds`                              | `@oblicua-canvas/core`     |
| Herramientas (`Interaction`): una máquina de estados sobre el puntero, sin DOM, que se prueba en Node con una sesión y una escena reales | `apps/web`                 |
| Snapping, cálculo de manijas y reglas de selección                                                                                       | `apps/web`                 |

**Redimensionar cambia el tamaño, no la escala.** `transformNodes` recibe una transformación de la página y la aplica a cada nodo de primer nivel de la selección. La escala nueva pasa a `size`, así los trazos y los radios no se deforman:

- Formas y marcos cambian su `size`. Los hijos de un marco no se tocan: quedan anclados arriba a la izquierda hasta que existan las constraints (Fase 2).
- Los grupos no tienen tamaño: la escala pasa a sus hijos.
- Los vectores también escalan los vértices y las tangentes de su red.
- Un texto que cambia de tamaño pasa a `autoResize: none` (revisado en H6: si solo cambia el ancho, pasa a alto automático; ver ADR 0023).
- Dar vuelta un nodo (espejo) queda en la transformación, con el tamaño siempre positivo.
- Los tamaños y las posiciones se redondean a millonésimas, para que no queden restos como 459,99999999999994.

Mover, redimensionar y rotar usan el mismo comando. El arrastre de la herramienta Mover es un comando compuesto (`nodes.drag`): duplica si se usa Alt, desplaza y cambia de contenedor. Así cada gesto queda como un solo paso del historial.

**Qué elige un clic.**

- El nodo de primer nivel bajo el puntero, también un marco si se toca su fondo.
- Si ya hay algo seleccionado dentro de un contenedor, se elige entre los hijos de ese contenedor: así se pasa de un hermano a otro.
- Doble clic entra un nivel. Ctrl/⌘+clic va directo al nodo más profundo.
- El rectángulo de selección toma los nodos del nivel actual que toca.
- Los nodos ocultos o bloqueados, y lo que un marco recorta, no se pueden tocar.
- Las líneas y los trazos finos se toman con 4 px de tolerancia.

Revisado en H6 ([ADR 0023](0023-texto-render-y-fuentes.md)): los marcos de primer nivel con contenido se eligen por su nombre, y su fondo funciona como el vacío.

**Manijas.**

- Las cuatro esquinas se muestran siempre. Las de los lados, solo si el marco mide más de 40 px en pantalla.
- Una manija se toma a 7 px, y se rota desde hasta 22 px por fuera de una esquina.
- Con un solo nodo, el marco sigue su rotación. Con varios, es la caja que los envuelve, alineada a los ejes.
- Mayús mantiene la proporción (en una manija de lado, la otra dimensión crece desde el centro). Alt redimensiona desde el centro.
- Al rotar, Mayús deja el ángulo final en múltiplos de 15°.

**Soltar dentro de un marco** hace al nodo hijo de ese marco, sin moverlo en pantalla. Sacarlo lo devuelve a la página. Un nodo que está dentro de un grupo no cambia de contenedor al arrastrarlo.

**Crear.**

- Arrastrando: Mayús hace la forma cuadrada y Alt la crea desde el centro. Un texto creado así tiene ancho fijo.
- Un clic solo crea la forma con su tamaño por defecto.
- La forma nueva va dentro del marco más profundo bajo el puntero.
- Con teclado, Enter crea la forma en el centro de la vista.
- Después de crear, la herramienta vuelve a Mover.

**Snapping y guías inteligentes.**

- Los bordes y el centro de lo que se mueve se ajustan a los bordes y centros de sus hermanos, de su contenedor y de los nodos de primer nivel que están a la vista, a 6 px de pantalla o menos.
- En un eje donde no hay nada cerca, se lleva a píxeles enteros.
- Al redimensionar se ajusta el borde que se arrastra, salvo que el marco esté rotado. Al crear se ajustan los dos puntos.
- Las guías se dibujan como líneas con una cruz en cada extremo, en el magenta de Oblicua Core. Los números de distancia llegan con el texto (H6).

**Overlay.** `Renderer.setOverlay` recibe también:

- el contorno del nodo bajo el puntero;
- el marco de una selección múltiple;
- las manijas;
- el rectángulo de selección;
- las guías.

Todo se dibuja con grosor constante en pantalla.

**Portapapeles.**

- Se usan los eventos `copy`, `cut` y `paste` del navegador.
- El contenido es un fragmento `.ocanvas`: los nodos completos, con la transformación de primer nivel en coordenadas de la página. Va con un tipo propio (`application/x-oblicua+json`) y también como texto, así funciona entre pestañas, entre documentos y en los tres navegadores, sin pedir permisos.
- Al pegar se valida con el esquema del formato.
- Lo pegado va dentro del marco seleccionado, o en la página. Si su lugar original se ve, queda ahí; si no, queda centrado en la vista.
- Si el navegador no entrega el evento, o lo entrega vacío, se usa lo último que se copió en esa pestaña. Lo necesitan las pruebas automatizadas y algunos navegadores.
- Con texto seleccionado o un campo enfocado, el portapapeles es de ellos.

**Sistema de atajos.**

- Una sola tabla (`shortcuts.ts`) dice qué hace cada combinación, y la misma tabla arma el diálogo "Atajos de teclado". El diálogo se abre con Ctrl/⌘+/ o con el botón de la barra superior.
- Las flechas empujan la selección 1 px, o 10 px con Mayús. Sin selección, con el lienzo enfocado, desplazan la vista.
- Con el lienzo enfocado: Tab y Mayús+Tab van al hermano siguiente o anterior, Enter selecciona los hijos (o crea, si hay una herramienta de forma) y Mayús+Enter selecciona el contenedor.
- **El lienzo no atrapa el teclado.** Sin selección, Tab mueve el foco como siempre, y Esc quita la selección.
- Esc en medio de un arrastre lo cancela y deja el documento como estaba.

**Pruebas de propiedades.** Las intenciones aleatorias de `@oblicua-canvas/core/testing` ahora también transforman y pegan. Por eso el fuzzing de convergencia de tres pares (ADR 0019) y la propiedad "deshacer todo vuelve al principio" (ADR 0017) cubren los comandos nuevos.

## Consecuencias

- Redimensionar una selección múltiple que contiene nodos rotados puede sesgarlos: la transformación admite un sesgo, y `size` toma la escala de cada eje.
- Las guías no muestran distancias hasta H6.
- Copiar y pegar con un navegador que no entrega los eventos del portapapeles solo funciona dentro de la misma pestaña.
- El panel de propiedades (H5) va a mostrar tamaños y posiciones limpios gracias al redondeo de `transformNodes`.
