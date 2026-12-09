# ADR 0020: Render del lienzo: escena neutral, descarte, navegación y snapshots

- **Estado:** Aceptada
- **Fecha:** 2026-12-06
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.5 y §5; amplía ADR 0007 y 0015

## Contexto

El hito H3 conecta el modelo con CanvasKit. Había que decidir cómo se separa el render del modelo, cómo se evita dibujar lo que no se ve, cómo se navega el lienzo, cómo se prueba un render en CI sin GPU y cómo se mide el rendimiento.

## Decisión

**Escena neutral (`@oblicua-canvas/renderer`).** Un `SceneItem` por nodo de escena, con datos planos que se pueden serializar:

- la geometría local: rectángulo con radios, elipse o path;
- las pinturas, con los gradientes ya ubicados en el espacio local;
- el trazo normalizado;
- la opacidad, la fusión, el recorte y la transformación local;
- la caja visual en la página, con el trazo incluido y calculada de forma conservadora.

`Scene` se arma desde `DocumentStore` y se actualiza con los parches de cada `ChangeEvent`. Reconstruye los nodos tocados y, si cambió la transformación o el contenedor de uno, todo su subárbol. Un test de propiedades exige que la escena actualizada así sea igual a armarla de cero, después de cualquier secuencia de ediciones, deshacer y rehacer.

**Geometría en `@oblicua-canvas/vector`.** Usa comandos de path neutrales (`M`, `L`, `C`, `Z`) para los polígonos, las estrellas, las esquinas redondeadas, la elipse y la conversión de redes vectoriales a path. La exportación (H9) va a usar la misma geometría.

**Descarte.** Hay un índice `rbush` por página con la caja visual de cada nodo que dibuja algo. Cada cuadro consulta la vista, marca los nodos visibles y sus ancestros, y recorre el árbol en orden de pintado solo por esas ramas. El mismo índice va a servir para el hit-testing de H4.

**Backend CanvasKit.**

- Dibuja sobre WebGL2, con `GetWebGLContext` y `MakeOnScreenGLSurface`. Cuando cambia el tamaño, crea otra superficie sobre el mismo contexto.
- Si no hay WebGL, usa una superficie por CPU. Si se pierde el contexto, lo recrea.
- Guarda en caché los paths y las pinturas de Skia de cada nodo, mientras su `SceneItem` sea el mismo objeto.
- Cuando el nodo tiene una sola pintura y no tiene hijos, la opacidad y la fusión se aplican a esa pintura. Si no, se usa una capa (`saveLayer`).
- Los trazos de adentro y de afuera se dibujan con el doble de ancho, recortados por la forma.
- El gradiente diamante es un shader SkSL.

**Interfaz `Renderer`** (ajusta la de §4.5):

| Método                          | Qué hace                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `attach(canvas)`                | Conecta el renderer a un lienzo.                                               |
| `resize(ancho, alto, densidad)` | Ajusta el tamaño de la superficie.                                             |
| `setPage(página)`               | Elige la página que se dibuja.                                                 |
| `setCamera(cámara)`             | Mueve la vista.                                                                |
| `setOverlay(capa)`              | Fija lo que se dibuja encima del documento (hoy, el contorno de la selección). |
| `update(cambios)`               | Avisa qué cambió en la escena.                                                 |
| `frame()`                       | Dibuja si hay algo pendiente.                                                  |
| `rasterize(pedido)`             | Rasteriza. Es sincrónica, porque CanvasKit rasteriza en el mismo hilo.         |
| `dispose()`                     | Libera todo.                                                                   |

**Cuadro bajo demanda.** El renderer pide `requestAnimationFrame` solo cuando algo cambió, y varios cambios en el mismo cuadro se dibujan una sola vez.

**Cámara.** Es estado de la interfaz, por página y en memoria: no se guarda en el documento.

- Al abrir una página con contenido, la vista se ajusta a ese contenido sin pasar del 100 %.
- Si la página está vacía, el origen queda arriba a la izquierda, al 100 %.
- El zoom va de 1 % a 25.600 %.

**Navegación** (como en Figma):

- La rueda y el trackpad desplazan la vista.
- Ctrl o ⌘ + rueda, y el pellizco, hacen zoom alrededor del puntero.
- Mayús + rueda desplaza en horizontal.
- Espacio + arrastrar, el botón del medio y la Mano también desplazan.
- Ctrl/⌘ + y Ctrl/⌘ − van a la potencia de dos siguiente.
- Mayús+0 vuelve al 100 %, Mayús+1 ajusta a todo y Mayús+2 ajusta a la selección. Se leen por tecla física (`code`), así funcionan con cualquier distribución de teclado.
- Las flechas desplazan cuando el lienzo tiene el foco y no hay selección. Desde H4, con una selección, mueven los nodos.

**Densidad de píxeles.** El lienzo mide su ancho y su alto multiplicados por `devicePixelRatio`. Se actualiza con `ResizeObserver` y cuando cambia la densidad (`matchMedia`).

**Carga.** `@oblicua-canvas/renderer` y el WASM de CanvasKit se cargan con `import()` al montar la interfaz, en paralelo con Loro. Medido con brotli: la app pesa 210 KiB y el WASM 3.180 KiB, de un presupuesto de 3.400. Quedan 220 KiB, que alcanzan para Taffy (0,16 MiB).

**Formato.** Las reglas de render que hacía falta fijar quedan en la sección "Cómo se dibuja" de [docs/formato](../formato/README.md#cómo-se-dibuja), sin cambiar el esquema:

- la posición de cada tipo de gradiente, con la convención de Figma;
- los polígonos y las estrellas estirados hasta ocupar su caja;
- los trazos de las formas abiertas, siempre centrados;
- el orden de pintado de un marco: rellenos, hijos y trazos.

**Texto.** Hasta H6, cada línea de texto se muestra como un bloque tenue.

**Snapshots de render.**

- Cada caso se rasteriza por CPU con CanvasKit en Node y se compara con su PNG de referencia (en `packages/renderer/test/__snapshots__`), usando `pixelmatch` (ISC).
- Se toleran diferencias en el 0,1 % de los píxeles, sin contar el antialiasing.
- El WASM es el mismo en todos los sistemas, así que el resultado es determinista.
- `OBLICUA_UPDATE_SNAPSHOTS=1` regenera las referencias.
- Otro test exige que dibujar solo una parte de la vista dé exactamente los mismos píxeles que recortar el dibujo completo. Así se verifica el descarte.

**Medición.**

- `pnpm bench` corre benchmarks en Node: armar la escena, actualizarla, consultar el índice y rasterizar por CPU.
- `pnpm bench:fps` mide los fps en Chromium con un documento sintético en memoria (`?escena=sintetica&nodos=N`), moviendo la cámara con eventos de rueda reales.
- Con `OBLICUA_FPS_HEADED=1` la medición usa la GPU. Sin ventana, Chromium dibuja por software y los números solo muestran la tendencia.
- La **máquina de referencia** es una notebook del equipo: AMD Ryzen 7 5700G con gráficos integrados Radeon, 16 GB y Windows 11. La línea base queda en `tools/bench/fps-base.json`.

## Línea base (10.000 nodos, máquina de referencia)

Chromium 159, WebGL2 sobre Direct3D 11, con ventana y una vista de 1440 × 900. Cada escenario dura 240 cuadros.

| Escenario                                      | Nodos visibles (mediana) | fps (promedio) | Intervalo entre cuadros p95 | CPU por cuadro p50 / p95 |
| ---------------------------------------------- | ------------------------ | -------------- | --------------------------- | ------------------------ |
| Desplazar con todo el documento a la vista     | 6.364                    | 46,7           | 33,8 ms                     | 18,6 / 30,2 ms           |
| Zoom entre el ajuste total y unas 3× más cerca | 4.169                    | 45,8           | 33,6 ms                     | 12,0 / 27,9 ms           |
| Desplazar al 100 %                             | 423                      | 59,8           | 17,2 ms                     | 1,6 / 2,1 ms             |

En Node, sobre la misma máquina:

| Operación                                    | Tiempo medio |
| -------------------------------------------- | ------------ |
| Armar la escena y su índice                  | 24 ms        |
| Desplazar 1.000 nodos y actualizar la escena | 7,7 ms       |
| Consultar la vista con todo visible          | 0,16 ms      |
| Cuadro por CPU de 1280 × 800, todo visible   | 65 ms        |
| Cuadro por CPU al 100 %                      | 9 ms         |

## Consecuencias

- El presupuesto de 60 fps con miles de nodos a la vista **todavía no se cumple**: dibujar miles de nodos de a uno lleva entre 12 y 19 ms de CPU por cuadro (mediana). Al 100 % sí se cumple. H10 aplica los pasos 3 a 5 de §4.5, en ese orden y según lo que digan las mediciones: caché de `Picture` por subárbol, nivel de detalle y tiles.
- El WASM queda al 94 % de su presupuesto. Una dependencia WASM nueva, aparte de Taffy, requiere revisar ADR 0015.
- Un contenedor `pass-through` con opacidad menor que 1 necesita una capa, y entonces los modos de fusión de sus hijos quedan aislados dentro de ella. Es una diferencia menor con Figma.
- La cámara no se recuerda entre visitas. Se puede guardar por documento en el dispositivo más adelante.
- Por ahora se dibuja en sRGB aunque el documento declare `display-p3`.
- Al compilar, Vite avisa que reemplaza `fs` y `path`, que solo usa la rama de Node de `canvaskit.js`. Es esperado.
