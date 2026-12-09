# ADR 0023: Texto I: render, fuentes y tamaño automático

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.6 y §9 (H6); amplía ADR 0007, 0015, 0020 y 0021

## Contexto

Hasta H5 los textos se veían como bloques. En H6 se dibujan de verdad, con fuentes reales, y el panel edita su estilo. Había que decidir de dónde salen las fuentes (cuatro orígenes posibles, uno de ellos con pedidos a terceros), cómo se mide un texto automático sin que `core` dependa de un motor de texto, y cómo se eligen los marcos ahora que sus nombres se pueden dibujar.

## Decisión

**Motor de texto.** SkParagraph de CanvasKit (HarfBuzz e ICU) en `@oblicua-canvas/renderer` (`TextEngine`). Verificado:

- CanvasKit dibuja WOFF2, también variables. El peso se aplica como variación del eje `wght`.
- El texto bidireccional (árabe, hebreo) se ordena solo, y los caracteres que la fuente principal no tiene salen de las fuentes de reemplazo.
- Las fuentes web vienen partidas por alfabeto (latin, latin-ext, cyrillic…). Cada archivo se registra en Skia como una familia propia, y en cada estilo se pasan juntos: primero los de la cara pedida, después los de reemplazo.

La escena neutral lleva el texto como tramos (`SceneText.spans`, uno solo en H6), listos para los estilos por tramo de H7. Las mayúsculas, minúsculas y el tipo título se aplican carácter por carácter, sin cambiar el largo del texto: así cada posición que se ve es la misma que la guardada.

**Cómo se dibuja**, como en Figma:

- El interlineado en px o en % reparte el espacio arriba y abajo de cada línea (`halfLeading`); "Auto" usa el de la fuente.
- El espaciado entre letras en % es relativo al tamaño de la fuente.
- La alineación vertical solo cuenta con tamaño fijo.
- Los rellenos, también los gradientes, pintan el texto en el espacio de su caja.
- Un texto de tamaño fijo puede desbordar su caja: la escena lo incluye en su caja visual para no recortarlo al descartar lo que está fuera de la vista.
- Un texto de ancho automático nunca se corta por ancho, aunque el ancho guardado haya quedado corto.
- Los trazos de texto quedan para más adelante.

**Fuentes: tres orígenes.** La `FontLibrary` del renderer no sabe de dónde vienen los archivos. Los consigue el `FontService` de la app, en este orden de prioridad:

1. **Incluidas:** Manrope, Montserrat y JetBrains Mono (OFL-1.1), las mismas de la interfaz. Ya están en el build: usarlas no suma peso. Manrope es la de reemplazo general.
2. **Google Fonts, por su API oficial** (decisión del equipo en H6, en lugar de Fontsource). El catálogo (1749 familias, 14 KiB comprimido) va con la app y se carga aparte, al abrir el editor: buscar no hace pedidos. Al usar una fuente se pide su CSS a `fonts.googleapis.com` y los WOFF2 a `fonts.gstatic.com`. **Google ve la IP de quien usa el editor.** El CSS y los archivos quedan en Cache Storage (`oblicua-canvas-fuentes-v1`) para usarlos sin conexión. De una fuente variable se pide el rango completo del eje `wght`, así un solo archivo sirve para todos los pesos. El catálogo se regenera con `pnpm fonts:catalog` (deja afuera las fuentes de marca de Google, que la API no sirve).
3. **Del equipo**, con Local Font Access, solo en Chrome y Edge. El navegador pide permiso la primera vez, con el botón "Usar las fuentes del equipo".

Solo se descargan las partes del alfabeto que usan los textos del documento. La latina se descarga siempre. Si aparece un carácter que ninguna fuente cargada puede dibujar, se busca la fuente Noto de su alfabeto en Google Fonts (árabe, hebreo, devanagari, japonés, coreano, emoji…) y se suma a las de reemplazo.

**Fuente que falta.** El texto se dibuja con la de reemplazo, y el panel avisa "Fuente no disponible". El documento conserva la familia pedida.

**Tamaño automático en el documento.** `core` define el puerto `TextMeasurer`, y la sesión lo recibe con `setTextMeasurer`, porque el motor carga después que el documento. El renderer lo implementa con caché: las últimas 2000 mediciones, que se descartan al cambiar las fuentes. Al terminar cada comando local, `fitTexts` vuelve a medir los textos automáticos que tocó la transacción:

- los creados;
- los que cambiaron de contenido, estilo o modo;
- en "alto automático", también los que cambiaron de ancho.

El tamaño nuevo se guarda en el mismo paso del historial. Así el archivo se lee sin motor de texto (principio 3) y deshacer devuelve todo junto.

No se mide en estos casos:

- los cambios remotos, que traen el tamaño calculado por quien los hizo;
- deshacer y rehacer, que restauran el tamaño guardado;
- cuando llega una fuente nueva: los textos se vuelven a dibujar, pero su tamaño guardado se respeta.

Por eso, al cambiar de fuente desde el panel, primero se descarga y después se aplica el cambio.

**Redimensionar un texto** (revisa ADR 0021), como en Figma: cambiar solo el ancho de un texto automático lo deja con "alto automático" y vuelve a medir el alto; cambiar el alto lo pasa a tamaño fijo.

**Comando nuevo:** `setTextStyle` (`text.style`) cambia campos del estilo de varios textos y conserva los demás de cada uno.

**Panel de texto.** Tiene:

- fuente, con buscador y lista virtual;
- estilo: peso e itálica, con los nombres de Figma (Regular, Bold Italic…);
- tamaño;
- interlineado: "Auto", px o %;
- espaciado entre letras: px o %;
- alineación horizontal y vertical;
- decoración;
- mayúsculas y minúsculas;
- tamaño automático: ancho y alto, solo alto, o fijo.

Los botones de opción única son grupos accesibles (`ToggleButtonGroup`).

**Nombres de los marcos y clic** (revisa ADR 0021):

- El nombre de cada marco de primer nivel se dibuja sobre su esquina en el overlay del renderer (`Overlay.labels`), con la fuente de la interfaz, cortado al ancho del marco y en el acento si está elegido o bajo el puntero.
- Un clic en el nombre elige el marco, y arrastrarlo lo mueve.
- El fondo de un marco de primer nivel con contenido es como el vacío: un clic deselecciona y arrastrar dibuja un rectángulo de selección entre sus hijos.
- Un marco ya elegido se sigue arrastrando desde su fondo, y Ctrl/⌘+clic lo elige como siempre.
- Un marco vacío se elige con un clic, como antes.

**Distancias.** Al mover, redimensionar o crear, el overlay muestra la distancia al vecino más cercano de cada lado (`Overlay.measures`): una línea con el número en una etiqueta magenta. Solo cuentan los vecinos que se superponen en el otro eje; los contenedores no.

## Consecuencias

- Usar una fuente de Google manda la IP de quien usa el editor a Google, la primera vez que se descarga. Las incluidas y las del equipo no hacen pedidos.
- El texto ocupa lo mismo en Chrome, Firefox y Safari, porque no depende de las fuentes del navegador. Las fuentes del equipo solo existen en Chrome y Edge: en otro navegador, un documento que las usa se ve con la de reemplazo y avisa.
- Las fuentes de reemplazo por alfabeto dependen de la red la primera vez.
- Los snapshots de texto se generan en Node con Manrope y Noto Sans Arabic y Hebrew (dependencias de desarrollo del renderer, OFL-1.1).
- Escribir y editar el texto en el lienzo, los estilos por tramo y la accesibilidad de la edición son H7.
