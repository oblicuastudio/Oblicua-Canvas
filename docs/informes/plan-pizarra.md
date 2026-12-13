# Plan: Pizarra de Oblicua Canvas (como FigJam)

- **Fecha:** 2026-12-11
- **Estado:** hecho. Formato 1.12 aprobado el 2026-12-12; W1–W7 terminados el 2026-12-13 (ADR 0062 a 0068).

## Qué es

Un **modo Pizarra** dentro del mismo editor, para pensar en equipo: lluvias de ideas, diagramas de flujo, retrospectivas y mapas mentales. Es lo que FigJam es para Figma, pero sin salir del archivo: se pasa de Diseño a Pizarra con un clic. Usa el mismo motor, así que hereda sin trabajo extra:

- la colaboración en tiempo real, los cursores y seguir a alguien;
- los comentarios, el historial de versiones y deshacer;
- las secciones, los textos con estilo y vínculos, las imágenes;
- el guardado sin conexión, la cuenta, el Inicio, compartir con enlace y exportar a PNG, SVG y PDF.

Lo nuevo son las piezas propias de una pizarra y una interfaz más simple.

## Lo que tiene la primera versión

| Pieza                        | Cómo funciona (como en FigJam)                                                                                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Notas adhesivas**          | Clic con la herramienta Nota (S) o arrastrar desde la barra. Se escribe enseguida y la nota crece con el texto. Siete colores. Muestra el nombre de quien la hizo. Ctrl/⌘+Enter crea otra al lado. |
| **Formas con texto**         | Cuadrado, círculo, rombo, triángulo, paralelogramo, cilindro, nube y flecha. El texto va centrado adentro. Colores de relleno y de borde.                                                          |
| **Conectores**               | Flechas que unen dos objetos y los siguen cuando se mueven. Recto, en codo o curvo. Puntas de flecha o círculo. Texto en el medio. Al pasar sobre un objeto aparecen sus cuatro puntos de anclaje. |
| **Crear conectado**          | Con un objeto elegido, un "+" en cada lado crea una forma igual conectada (la forma más rápida de armar un diagrama).                                                                              |
| **Lapicera y resaltador**    | Trazos a mano alzada, suavizados, en cuatro colores y tres grosores. El resaltador es semitransparente. Borrador de trazos.                                                                        |
| **Sellos y reacciones**      | Sellos (+1, ❤️, ✅, ❓…) que quedan sobre una nota, y reacciones que vuelan y desaparecen (no se guardan, viajan por la presencia).                                                                |
| **Secciones y texto suelto** | Los mismos del editor.                                                                                                                                                                             |
| **Plantillas**               | Lluvia de ideas, retrospectiva, diagrama de flujo, mapa mental, mapa de recorrido del usuario y planificación semanal.                                                                             |
| **Interfaz**                 | Fondo claro con puntos, barra de herramientas abajo, panel de propiedades flotante sobre lo elegido (color, tamaño, estilo) en lugar del panel fijo de la derecha.                                 |

**Después (no en la primera versión):** votaciones, temporizador, _spotlight_ (que todos vean lo que muestra quien presenta), tablas, mapas mentales automáticos, y agrupar o resumir notas con IA.

## Decisiones para aprobar

### 1. Tipos de capa nuevos: formato 1.12 (recomendado)

| Opción                                                                    | A favor                                                                                                                     | En contra                                                                                                         |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **A. Tipos nuevos: `sticky`, `shapeWithText`, `connector` (recomendada)** | Cada pieza sabe lo que es: el editor, las exportaciones y los plugins las tratan bien. Los archivos quedan chicos y claros. | Cambia el formato (versión 1.12, compatible: solo agrega).                                                        |
| B. Reusar marcos y vectores con una marca en `pluginData`                 | No cambia el formato.                                                                                                       | Frágil: cualquier edición de las piezas internas rompe la nota o el conector. Las exportaciones no las entienden. |

Detalle de la opción A:

- **`sticky`** y **`shapeWithText`**: un contenedor con **un texto adentro** que maneja el editor. Así reusan todo lo que ya existe del texto (escribir en el lienzo, fuentes, estilos por tramo, vínculos, medir), sin tocar el motor de texto. Una regla del núcleo ajusta el alto de la nota al de su texto, como hoy se ajustan los textos automáticos.
  - `sticky`: `color` (uno de siete), `author`, `wide` (nota ancha).
  - `shapeWithText`: `shape` (cuadrado, círculo, rombo…), rellenos y trazo.
- **`connector`**: `start` y `end`, cada uno con el id del objeto al que se pega y el lado (o un punto suelto); `lineType` (`straight`, `elbowed`, `curved`); `startCap` y `endCap`; trazo; texto opcional. El núcleo calcula el camino y lo guarda en el conector, en el mismo paso en que se mueve un objeto pegado (como hoy el auto-layout). Así el render, las exportaciones y la colaboración solo leen el resultado.
- **Modo, no archivo:** el modo (Diseño, Prototipo, Desarrollo, Pizarra) es de la interfaz, no del documento. Cada página puede recordar el último modo en que se usó (`page.mode` opcional), así una página de ideas abre en Pizarra. Notas, formas y conectores conviven con los marcos en el mismo archivo.

### 2. Un modo del mismo editor (decidido el 2026-12-11)

El equipo prefiere **todo en el mismo editor**, cómodo, sin cambiar de archivo. Arriba va una barra flotante, como la de Figma pero arriba, con las herramientas y los modos **Diseño · Prototipo · Desarrollo · Pizarra**. Los paneles de Capas y Propiedades pasan a ser tarjetas flotantes. En modo Pizarra cambian las herramientas (nota, forma, conector, lapicera, sellos) y el lienzo puede verse claro con puntos. La referencia visual está en `docs/referencias/`.

### 3. Pizarra clara

Recomiendo **lienzo claro con puntos y la interfaz (barras, menús) oscura** en la primera versión: es barato y se lee bien. El tema claro completo del editor ya está en la lista de pendientes y llega después para los dos tipos.

## Referencia visual (2026-12-11)

El equipo armó dos imágenes de referencia: [modo Diseño](../referencias/modo-diseno.webp) y [modo Pizarra](../referencias/modo-pizarra.webp). La captura de cómo estaba el editor antes es [editor-actual.png](../referencias/editor-actual.png). Lo que se toma de ellas:

**En todos los modos**

- **Arriba a la izquierda:** el símbolo de Oblicua y el nombre del archivo con una flecha. Ese menú reúne lo que hoy está en Archivo, Plugins y Ver, y el idioma (como el menú del archivo de Figma).
- **Arriba al centro, una barra flotante en forma de píldora**, en tres partes separadas por líneas:
  - las herramientas del modo;
  - el selector **Diseño · Prototipo · Desarrollo · Pizarra**, con el modo activo en violeta;
  - el botón **OBLICUA AI** con borde de colores.
- **Arriba a la derecha:** los avatares de quienes están conectados, presentar (▶), **Compartir** en violeta y el **zoom** como un menú ("43 %").
- **Capas y Propiedades como tarjetas flotantes** con bordes redondeados y margen. El lienzo ocupa toda la ventana por detrás.
- **Sin barra de estado abajo.** Lo que mostraba (guardado, conexión, zoom) pasa a la barra de arriba o a avisos.

**Modo Diseño:** las herramientas de siempre (mover, marco, sección, formas, pluma, texto, mano, comentario). Las tarjetas muestran lo mismo que los paneles de hoy.

**Modo Pizarra**

- **Lienzo claro** (#F6F5F8) con puntos. La barra y la tarjeta de Capas siguen oscuras, y los controles de arriba a la derecha se ven sobre fondo claro.
- **Herramientas:** nota, forma con texto, conector, lapicera, resaltador, sellos y texto.
- **Sin tarjeta de Propiedades.** Sobre lo elegido aparece una **barra contextual** chica y oscura: colores, tamaño de letra, negrita, cursiva y alineación.
- **Notas cuadradas** de colores pastel (amarillo, rosa, verde, celeste, violeta), con texto grande y el **nombre de quien la hizo** abajo.
- **Sellos** (👍 ❤️) pegados a una esquina de la nota.
- **Formas con texto** con relleno pastel y borde oscuro. **Conectores** con flecha y etiqueta ("Sí", "No").
- **Títulos grandes** sueltos para separar zonas.
- **Cursores con nombre**, como hoy en la colaboración.

## Hitos

Uno por vez, cada uno con tests, E2E, ADR y su commit, como siempre.

| Hito                                              | Contenido                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **W1. Barra flotante y modos**                    | Barra flotante arriba con herramientas y modos (Diseño, Prototipo, Desarrollo, Pizarra); Capas y Propiedades como tarjetas flotantes; el modo Prototipo y el de Desarrollo pasan a esa barra. Formato 1.12 (`page.mode`). Modo Pizarra con lienzo claro con puntos y las herramientas que ya existen. |
| **W2. Notas adhesivas**                           | Nodo `sticky`, herramienta Nota (S), colores, autor, crecer con el texto, Ctrl/⌘+Enter para la siguiente, Alt+arrastrar para duplicar.                                                                                                                                                                |
| **W3. Formas con texto**                          | Nodo `shapeWithText` con ocho formas, texto centrado, cambiar de forma sin perder el texto.                                                                                                                                                                                                           |
| **W4. Conectores**                                | Nodo `connector`, herramienta (X), puntos de anclaje, seguir a los objetos, recto, codo y curvo, puntas, texto en el conector, "+" para crear conectado. Es el hito más grande.                                                                                                                       |
| **W5. Lapicera, resaltador, sellos y reacciones** | Trazos a mano alzada suavizados (vectores), borrador, sellos guardados y reacciones por presencia.                                                                                                                                                                                                    |
| **W6. Plantillas**                                | Seis plantillas de pizarra en la comunidad del Inicio. Exportar a PNG y PDF ya funciona.                                                                                                                                                                                                              |
| **W7. Extras de colaboración**                    | Votaciones, temporizador y _spotlight_.                                                                                                                                                                                                                                                               |

**Riesgos:**

- Conectores: recalcular los caminos rápido cuando se mueven muchos objetos a la vez, y que el codo esquive los objetos de forma razonable. Primero un ruteo simple (sin esquivar) y después uno mejor.
- Editar el texto de una nota con doble clic, cuando lo elegido es la nota y no su texto: hay que enseñarle a la interacción a entrar directo al texto de adentro.
- Dos personas que editan la misma nota a la vez: se resuelve como hoy cualquier texto (Loro), sin trabajo extra.

## Cómo seguimos

Mañana, con las tres decisiones aprobadas (o cambiadas), empiezo por **W1**. Los arreglos rápidos de la interfaz y las listas en el texto siguen en la lista y se pueden intercalar entre hitos.
