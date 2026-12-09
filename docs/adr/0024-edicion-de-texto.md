# ADR 0024: Texto II: edición en el lienzo y estilos por tramo

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.6 y §9 (H7); amplía ADR 0021 y 0023

## Contexto

Desde H6 los textos se dibujan con fuentes reales, pero solo se editaban desde el panel. En H7 se escriben en el lienzo: cursor, selección, IME, portapapeles y deshacer, con estilos distintos en partes de un mismo texto. Es el riesgo 2 de la arquitectura: un editor de texto sobre un lienzo tiene que funcionar con teclados de todo el mundo y con lectores de pantalla.

## Decisión

**Estilos por tramo en el formato.** El nodo `text` suma `styleRuns: [{ start, end, style }]`, por defecto `[]`. Es un agregado compatible: un lector anterior lo ignora, lo conserva y dibuja todo con `style`.

- `start` y `end` son índices en unidades UTF-16, como `String.length` y la selección de un campo del navegador. `end` no se incluye.
- `style` (`TextStyleOverride`) cambia solo algunos campos: familia, peso, estilo, tamaño, interlineado, espaciado, decoración, mayúsculas y rellenos. La alineación es del párrafo y no va por tramo.
- Los tramos se guardan en forma canónica (`normalizeRuns`): ordenados, sin superponerse, sin campos iguales al estilo del texto y con los vecinos iguales unidos. Así dos ediciones que dejan el mismo resultado dejan el mismo documento.

**Comandos** (en `core`, con funciones puras en `text/runs.ts`):

- `replaceText` escribe, borra o reemplaza un rango. Lo escrito toma el estilo del carácter anterior, o el que se eligió con el cursor quieto (`style`).
- `setTextRangeStyle` da estilo a un rango. Si el rango es todo el texto, el cambio va a `style` y a `fills`, y sale de los tramos (como en Figma).
- `setTextStyle` (H6) ahora también quita de los tramos los campos que cambia para todo el texto.
- Las intenciones aleatorias de las pruebas escriben y dan estilo a partes de textos. Así el fuzzing de convergencia de tres pares (ADR 0019) también cubre la edición de texto.
- Una prueba de propiedades compara los tramos con un modelo carácter por carácter.

El contenido sigue siendo un valor atómico en el CRDT (§4.2): si dos personas escriben a la vez en el mismo texto, gana la última. Texto CRDT carácter por carácter queda para la Fase 3, si la colaboración lo pide.

**Render.** La escena arma un tramo por parte con estilo propio. Un tramo puede tener rellenos propios: se dibuja una capa por relleno, y en cada capa cada tramo usa el suyo (o el del texto).

`TextGeometry` (renderer) responde, sobre el mismo párrafo que se dibuja:

- dónde va el cursor, también en texto bidireccional;
- qué rectángulos cubre una selección, línea por línea;
- qué carácter está bajo un punto;
- cuál es la línea de arriba o de abajo, manteniendo la posición horizontal;
- dónde empieza y termina cada línea.

El overlay dibuja la selección, el cursor (parpadea cada 530 ms) y el subrayado de lo que se compone con un IME.

**Teclado: un `<textarea>` oculto** (`TextEditor`, en `apps/web`):

- Mientras se edita, el campo tiene el texto completo y la misma selección que el lienzo.
- Cada cambio del campo (escribir, borrar, pegar, componer con IME, autocorrector) se traduce en un `replaceText`, comparando el antes y el después con la posición del cursor (`diffText`). Así funcionan los acentos muertos, los IME de japonés, chino y coreano, y el pegado de texto plano en los tres navegadores, sin reimplementar el teclado.
- El campo queda sobre el cursor, invisible: la ventana de candidatos del IME aparece al lado de lo que se escribe.
- Lo que el campo resolvería con su propio corte de líneas lo resuelve el editor con la geometría del lienzo: arriba, abajo, Inicio y Fin.
- Izquierda, derecha, por palabra (Ctrl/⌥), Ctrl/⌘+A, copiar, cortar y pegar quedan en manos del navegador.
- **EditContext** (Chromium) no se usa todavía. El `<textarea>` ya cubre los tres navegadores con el mismo código. EditContext se puede sumar como mejora si aparece un caso que el campo no resuelva.

**Comportamiento**, como en Figma:

- **Entrar a editar:**
  - doble clic sobre un texto (el cursor queda en ese punto);
  - Enter con un texto elegido (queda todo seleccionado);
  - la herramienta Texto: un clic crea un texto vacío y ya se escribe; arrastrar crea uno de ancho fijo.
- **Salir:**
  - Esc (el texto queda elegido);
  - un clic fuera del texto, que después hace lo de siempre;
  - elegir otra herramienta, otra capa u otra página.
  - Un texto que queda vacío se borra.
- **Elegir con el puntero:** un clic ubica el cursor, Mayús+clic extiende, doble clic elige la palabra, triple clic el párrafo, y arrastrar elige.
- **Historial:** escribir seguido es un solo paso. Mover el cursor o hacer una pausa de más de un segundo empieza otro. Ctrl/⌘+Z y Ctrl/⌘+Mayús+Z (o Ctrl+Y) deshacen y rehacen sin salir de la edición.
- **Estilo:** Ctrl/⌘+B, I y U ponen o quitan negrita, cursiva y subrayado.
  - El panel de texto muestra y cambia el estilo de lo seleccionado ("Mixto" si hay tramos distintos), y el panel de relleno, su color.
  - Con el cursor quieto, el estilo elegido queda para lo próximo que se escriba.
  - Una fuente nueva se descarga antes de aplicarla.
- **Tamaño automático:** se vuelve a medir con cada cambio, en el mismo paso del historial (ADR 0023).
- **Sin manijas:** mientras se edita no se ven las manijas, solo el contorno del texto.

**Accesibilidad.** El campo que recibe el teclado es un `textbox` real, con nombre ("Editar el texto «Título»"). Su contenido y su selección son los del texto, así un lector de pantalla lee lo que se escribe y por dónde va el cursor. Esc siempre sale: el teclado no queda atrapado.

## Consecuencias

- Las pruebas de punta a punta cubren escritura, selección, IME, portapapeles, deshacer, doble clic y estilos por tramo en Chromium, Firefox y WebKit.
  - En Chromium el IME es real (protocolo de Chrome). En Firefox y WebKit se simulan sus eventos sobre el campo.
  - El portapapeles no se prueba en WebKit, porque Playwright no deja leerlo.
- Pegar desde otra aplicación trae solo texto plano. Pegar con estilos (entre textos de Oblicua Canvas) queda para más adelante.
- Las mayúsculas y minúsculas se aplican sin cambiar el largo (ADR 0023), así cada posición del cursor corresponde al texto guardado.
- Los textos con tramos se dibujan bien en cualquier lector de `.ocanvas`, aunque sea anterior a este cambio: sin los tramos, se ven con el estilo del texto.
