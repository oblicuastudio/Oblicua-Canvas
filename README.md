# Oblicua Canvas

Editor de diseño de interfaces de **Oblicua Core**: local-first, con formato abierto, render nativo vía WebAssembly y colaboración en tiempo real basada en CRDT.

Antes se llamaba **Oblik** (hasta el 2026-12-08). Los archivos `.oblik` se siguen abriendo; los nuevos son `.ocanvas`. Repositorio privado: [oblicuastudio/Oblicua-Canvas](https://github.com/oblicuastudio/Oblicua-Canvas).

## Estado

| Hito | Contenido                                                             | Estado                 |
| ---- | --------------------------------------------------------------------- | ---------------------- |
| H0   | Fundaciones del monorepo, sistema de diseño, idiomas, CI              | ✓ `424fd64`            |
| H1   | Formato `.ocanvas` (esquema, JSON Schema, SDK) y modelo del documento | ✓ `533055f`            |
| H2   | Sincronización local con Loro, guardado en el dispositivo, pestañas   | ✓ `14e3a8b`            |
| H3   | Lienzo y render con CanvasKit                                         | ✓ `99d35f7`            |
| H4   | Selección y transformación                                            | ✓ `dabd524`            |
| H5   | Paneles, alineación y guías                                           | ✓ `72da8ca`            |
| H6   | Texto I: render y propiedades                                         | ✓ `d5b83a9`            |
| H7   | Texto II: edición en el lienzo                                        | ✓ `c2bd4dc`            |
| H8   | Vectores con pluma                                                    | ✓ `3516072`            |
| H9   | Archivos y exportación                                                | ✓ `c6db6b6`            |
| H10  | Cierre de la Fase 1                                                   | ✓ tag `v0.1.0` (local) |
| H11  | Imágenes y efectos (formato 1.1)                                      | ✓ `412b884`            |
| H12  | Máscaras, booleanas vivas y redes vectoriales (formato 1.2)           | ✓ `cf7531e`            |
| H13  | Componentes e instancias (formato 1.3)                                | ✓ `947e6a9`            |
| H14  | Variantes y propiedades de componente (formato 1.4)                   | ✓ `afefd50`            |
| H15  | Variables y estilos locales (formato 1.5)                             | ✓ `e1981b4`, `656bda3` |
| H16  | Auto-layout con Taffy y constraints (formato 1.6)                     | ✓ `183a5f6`, `36def9e` |
| H17  | Grilla y exportación PDF (formato 1.7)                                | ✓ `fb4cb3f`, `36def9e` |
| H18  | Cierre de la Fase 2                                                   | ✓ tag `v0.2.0` (local) |
| H19  | Servidor de sync y compartir con enlaces                              | ✓ `05f01de`, `93bf9ed` |
| H20  | Presencia: cursores, selección ajena y seguir a alguien               | ✓ `bfac780`            |
| H21  | Comentarios anclados, con hilos (formato 1.8)                         | ✓ `85dd2e4`            |
| H22  | Modo desarrollador: inspección, medidas, CSS y tokens, assets         | ✓ `db1cc1a`            |
| H23  | Exportación a React y HTML + CSS, `codeBindings` (formato 1.9)        | ✓ `fe96de0`            |
| H24  | Exportación a Roblox (Luau), Unity UI Toolkit y Flutter               | ✓ `6a5b310`            |
| H25  | Prototipado: interacciones, transiciones y vista previa (1.10)        | ✓ `59f8c5d`            |
| —    | Cierre de la Fase 3                                                   | ✓ tag `v0.3.0` (local) |
| H26  | Runtime de plugins y API v1                                           | ✓                      |
| H32  | Acciones rápidas (paleta de comandos)                                 | ✓                      |
| H33  | Seleccionar lo igual, invertir y copiar y pegar propiedades           | ✓                      |
| H34  | Menú contextual (clic derecho)                                        | ✓                      |
| H35  | Modo contornos, vista previa de píxeles y grilla                      | ✓                      |
| H36  | Buscar y reemplazar                                                   | ✓                      |
| H37  | Importar páginas web                                                  | ✓                      |
| H38  | Cuentas propias y documentos en la nube                               | ✓                      |
| —    | Inicio: renombrar, duplicar, favoritos, papelera y proyectos          | ✓                      |
| —    | Historial de versiones con puntos guardados                           | ✓                      |
| —    | Secciones y estado de página (formato 1.11)                           | ✓                      |
| —    | Hipervínculos en el texto (formato 1.11)                              | ✓                      |
| W1   | Barra flotante con modos: Diseño, Prototipo, Desarrollo y Pizarra     | ✓                      |
| W2   | Notas adhesivas en la Pizarra                                         | ✓                      |
| W3   | Formas con texto en la Pizarra                                        | ✓                      |
| W4   | Conectores en la Pizarra                                              | ✓                      |
| W5   | Lapicera, resaltador, borrador, sellos y reacciones                   | ✓                      |
| W6   | Plantillas de pizarra en la comunidad                                 | ✓                      |
| W7   | Temporizador, votación y spotlight                                    | ✓                      |
| —    | La Pizarra como espacio aparte del archivo (ADR 0074)                 | ✓                      |
| —    | Estructura nueva: modos arriba, herramientas abajo (ADR 0075)         | ✓                      |
| —    | Panel de Recursos: formas, íconos, textos, subidos, marca e IA (0076) | ✓                      |

**Qué se puede hacer hoy en el editor:**

- El documento se abre solo: el último usado en este dispositivo, o uno nuevo.
- El lienzo dibuja el documento con CanvasKit sobre WebGL2 (o por CPU si no hay WebGL): marcos, rectángulos, elipses, polígonos, estrellas, líneas y vectores, con rellenos sólidos y gradientes, trazos, radios, opacidad, modos de fusión y recorte.
- Los textos se dibujan con SkParagraph: acentos, ñ, texto bidireccional (árabe, hebreo), pesos de fuentes variables, interlineado, espaciado, alineación horizontal y vertical, subrayado y tachado, mayúsculas, minúsculas o tipo título, y gradientes.
- Fuentes: las incluidas (Manrope, Montserrat y JetBrains Mono), el catálogo de Google Fonts (se descarga al usarla y queda guardada para usar sin conexión) y las del equipo en Chrome y Edge. Si falta una, el texto se ve con otra y el panel avisa. Los alfabetos que no tiene ninguna fuente cargada (japonés, devanagari…) traen su Noto de Google.
- Escribir en el lienzo: con la herramienta Texto (T) un clic crea un texto y ya se escribe; doble clic o Enter edita uno que existe, y Esc termina. Cursor y selección con el teclado (flechas, Inicio, Fin, por palabra) y el puntero (clic, Mayús+clic, doble clic para la palabra, triple clic para el párrafo, arrastrar). Funciona con IME (acentos, japonés, chino), copiar, cortar y pegar, y deshacer sin salir de la edición. Ctrl/⌘+B, I y U ponen negrita, cursiva y subrayado.
- Estilos por tramo: el panel de texto y el de relleno cambian solo lo seleccionado, y muestran "Mixto" si hay estilos distintos.
- Panel de texto: fuente con buscador, estilo, tamaño, interlineado, espaciado, alineación, decoración, mayúsculas y tamaño automático (ancho y alto, solo alto o fijo). El tamaño de los textos automáticos se guarda en el documento, en el mismo paso del historial.
- Con Marco (F), Rectángulo (R), Elipse (O) o Texto (T) se crea arrastrando (Mayús: cuadrado; Alt: desde el centro) o con un clic (tamaño por defecto). La forma queda dentro del marco que está debajo.
- Pluma (P): clic para puntos rectos, arrastrar para curvos (Alt rompe la simetría, Mayús lleva a 45°), clic en el primer punto para cerrar, Enter o Esc para terminar.
- Edición de puntos (Enter o doble clic sobre un vector): elegir, mover y borrar puntos (el camino se cura), arrastrar manijas, doble clic para alternar recto y curvo o para agregar un punto en un segmento.
- Aplanar (Ctrl/⌘+E) convierte rectángulos, elipses, polígonos, estrellas y líneas en vectores. Pegar un SVG de otra aplicación crea vectores.
- Los marcos de primer nivel muestran su nombre sobre el lienzo: un clic en el nombre los elige. En el fondo de un marco con contenido, un clic deselecciona y arrastrar elige a sus hijos (como en Figma).
- Con Mover (V): un clic elige, Mayús+clic suma o quita, Ctrl/⌘+clic elige dentro de grupos y marcos, el doble clic entra un nivel y arrastrar en el vacío dibuja un rectángulo de selección. Arrastrar mueve (Mayús: un solo eje; Alt: una copia) y soltar sobre un marco lo mete adentro.
- La selección tiene manijas para redimensionar (Mayús: en proporción; Alt: desde el centro) y se rota desde afuera de una esquina (Mayús: de a 15°). Mover, redimensionar y crear se ajustan a los bordes y centros de los objetos cercanos, con guías y la distancia a los vecinos.
- Las flechas empujan la selección (10 px con Mayús); Ctrl/⌘+D duplica; Ctrl/⌘+C, X y V copian, cortan y pegan, también entre pestañas y documentos. Con el lienzo enfocado: Tab recorre las capas, Enter entra a los hijos (o crea la forma de la herramienta activa en el centro) y Mayús+Enter sube al contenedor. Ctrl/⌘+Mayús+? muestra todos los atajos.
- Navegación: la rueda o el trackpad desplazan; Ctrl/⌘ + rueda o pellizcar hacen zoom; espacio + arrastrar, el botón del medio o la Mano (H) también desplazan. Ctrl + y Ctrl − acercan y alejan, Mayús+0 vuelve al 100 %, Mayús+1 muestra todo y Mayús+2 la selección. Con el lienzo enfocado y sin selección, las flechas desplazan.
- Panel de capas: árbol accesible y virtualizado que se despliega hasta la selección, reordenar arrastrando (o con Ctrl/⌘+[ y ]), renombrar (doble clic o F2), ocultar y bloquear. Páginas: agregar, elegir, renombrar, eliminar y reordenar.
- Panel de propiedades: alinear y distribuir, posición, tamaño y rotación, opacidad, modo de fusión, recorte, radios (también por esquina), rellenos y trazos con gradientes e imágenes, efectos, y valores "Mixto" con varias capas. Los campos aceptan flechas y arrastrar su etiqueta.
- Imágenes: pegarlas o soltarlas sobre el editor (o Archivo → "Colocar una imagen…", Ctrl/⌘+Mayús+K) crea un rectángulo con la imagen a su tamaño. Como relleno, con los modos rellenar, ajustar, recortar y mosaico, y exposición, contraste y saturación. Quedan en el dispositivo y viajan dentro del `.ocanvas`.
- Efectos: sombra exterior e interior (con desplazamiento, desenfoque, propagación y color), desenfoque de capa y de fondo; también en PNG y en SVG (como filtros).
- Operaciones booleanas vivas: unión, resta, intersección y exclusión (Alt+Mayús+U, S, I y E, o el panel). Se recalculan al editar sus hijos y se aplanan con Ctrl/⌘+E.
- Máscaras: Ctrl/⌘+Alt+M usa la capa de abajo como máscara de las demás (por alfa, por forma o por luminancia).
- Redes vectoriales: la pluma sigue desde un punto de un vector elegido (ramas) y une a otro punto; en la edición de puntos, el balde (B) rellena o vacía cada zona cerrada.
- Componentes (Ctrl/⌘+Alt+K) e instancias que siguen sus cambios, salvo lo que se cambió en cada una. Duplicar un componente crea una instancia; desde el panel: crear instancias, ir al componente principal, intercambiarlo, restablecer los cambios y desacoplar (Ctrl/⌘+Alt+B).
- Variantes: combinar componentes como variantes y agregar variantes; las instancias cambian de variante desde el panel conservando sus cambios. Propiedades de componente booleanas, de texto y de intercambio de instancia, vinculadas a capas del componente.
- Variables locales: colecciones con modos (claro y oscuro), variables de color, número, texto y booleanas con alias; se vinculan a rellenos, trazos, opacidad, radio y grosor, y cada marco o página elige el modo. Estilos locales de relleno, trazo, texto y efectos.
- Auto-layout (Mayús+A, ADR 0090): al agregarlo a una pantalla nada se mueve, porque la dirección, el orden, los espacios y los márgenes salen de dónde están las capas. Horizontal, vertical o en grilla (con cantidad de columnas y filas), con espacio, margen interno, alineación, envolver, ajustar al contenido y llenar, y posición absoluta; arrastrar y las flechas reordenan. El espacio y los márgenes se arrastran sobre el lienzo (ADR 0091; Mayús de a 10, Alt el de enfrente, Alt+Mayús los cuatro) y con un clic se escriben. "Ordenar" deja lo elegido en una fila, columna o grilla pareja. Constraints en los marcos sin auto-layout.
- Selector de color con área, matiz y opacidad, y campos HEX y OKLCH.
- Guías de los marcos (ADR 0092): columnas, filas y cuadrícula, con las columnas que van con cada pantalla; las capas se ajustan a ellas y Mayús+G las muestra u oculta. No se exportan.
- Reglas (Mayús+R) y guías: se arrastran desde las reglas, se guardan en la página y las formas se ajustan a ellas.
- Ctrl+Z deshace (cada arrastre es un solo paso), Ctrl+Mayús+Z rehace, Supr elimina y Esc quita la selección o cancela el arrastre en curso.
- Todo se guarda en el dispositivo (IndexedDB) y se sincroniza entre pestañas del mismo navegador.
- Compartir (botón arriba a la derecha): sube el documento al servidor de colaboración y crea enlaces para ver o para editar, con vencimiento opcional. Quien abre un enlace recibe el documento, que queda también en su dispositivo, y los cambios van y vienen en tiempo real. Sin conexión se sigue editando y, al volver, se mezcla. Con un enlace para ver, el editor queda en solo lectura. La barra de estado muestra la conexión.
- Presencia: los avatares de quienes están en el documento, sus punteros con su nombre y lo que eligió cada uno, en su color. Un clic en un avatar sigue a esa persona (su página y lo que tiene a la vista) hasta mover la vista propia. Desde el avatar propio se elige el nombre con el que te ven.
- Comentarios (C): un clic en el lienzo deja un comentario anclado a la capa que está debajo (se mueve con ella); los hilos tienen respuestas y se resuelven, y el panel derecho los lista. Viajan con el documento (dispositivo, pestañas, servidor) y dentro del `.ocanvas`.
- Modo desarrollador (Mayús+D o el botón "Desarrollo"): el lienzo queda en solo lectura y el panel Inspeccionar muestra las medidas, los colores con sus variables, la tipografía y el CSS de la capa (con `var(--token)` donde hay variables) para copiar, y exporta en PNG, SVG o PDF. Con una capa elegida, el puntero mide la distancia a otra (en el modo diseño, con Alt). Quien solo puede ver también lo usa.
- Código (en el modo desarrollador): la capa con todo lo que tiene adentro en HTML + CSS, React (TSX + CSS Modules), Roblox (un LocalScript de Luau), Unity (UXML + USS) o Flutter (Dart), para copiar o descargar en un `.zip` con sus imágenes. Lo que un destino no puede dibujar queda anotado en el código. Un componente puede vincularse a un componente de código (paquete y export, en su panel): sus instancias se exportan a React como ese componente, con sus propiedades como props.
- Prototipo: en la sección Prototipo del panel, cada capa puede llevar a otro marco (al hacer clic, al pasar el puntero o después de una espera, con una transición), volver o abrir un enlace. "Presentar" muestra el prototipo a pantalla completa.
- Plugins (ADR 0087): 30 incluidos y gratis, sin cuenta ni instalación, en Recursos → Plugins con buscador: texto de relleno, datos de ejemplo, gráficos, tablas, QR, calendario, avatares, wireframes, botones, modo oscuro, patrones, paletas, degradados, sombras, escala tipográfica, maquetas de dispositivos, isométrico, repetir, flechas, contraste, revisar el diseño, renombrar capas y más. El menú Plugins también los tiene, importa plugins propios desde sus archivos (`manifest.json`, código e interfaz) y repite el último con Ctrl/⌘+Alt+P. Cada plugin corre aislado y lo que hace se deshace de una vez. Cómo escribir uno: [docs/plugins](docs/plugins/README.md).
- Menú Archivo: documento nuevo, abrir (Ctrl/⌘+O) un `.ocanvas` o `.ocanvas.json` (también soltándolo sobre el editor), documentos recientes, guardar (Ctrl/⌘+S; en Chrome y Edge, sobre el mismo archivo) y guardar como (Ctrl/⌘+Mayús+S).
- Archivo → "Abrir la demostración" abre un documento con lo de las Fases 1 y 2 (`packages/format/fixtures/demo.ocanvas.json`).
- Rinde 60 fps al desplazar y hacer zoom con 10.000 nodos en la máquina de referencia, abre un documento de ese tamaño en menos de 2 s y ocupa 161 MiB (ADR 0027).
- Exportar capas en PNG (con el mismo motor que la pantalla, a cualquier escala), SVG semántico y PDF vectorial, con la configuración de cada capa en el panel (como la sección Export de Figma). Ctrl/⌘+Mayús+E exporta la selección.
- **Inicio** (rediseñado el 2026-12-11, ver `apps/web/DESIGN.md`): oscuro y simple. Arriba, sobre una grilla con una luz violeta que sigue al puntero y cursores de colores como los de la colaboración, una caja que busca tus archivos y plantillas mientras escribís y, con Enter o "Crear diseño", empieza un diseño con esa idea. Debajo, botones para empezar con un tamaño, tus archivos y la comunidad. Costado con el símbolo de Oblicua, "Nuevo diseño" y la navegación.
- **Organizar los archivos** (ADR 0058), como en Figma: desde el menú de cada tarjeta, renombrar en el lugar, duplicar, agregar a favoritos, mover a un proyecto y mandar a la papelera. En el costado, Favoritos, Papelera (restaurar, eliminar para siempre, vaciar; se vacía sola a los 30 días) y tus proyectos, con "+" para crear uno. Con la cuenta abierta, todo eso se ve igual en cualquier computadora.
- **Historial de versiones** (ADR 0059), como en Figma: Archivo → "Guardar en el historial de versiones…" (Ctrl/⌘+Alt+S) con nombre y descripción, y un guardado automático cada 30 minutos de trabajo. "Ver el historial de versiones" muestra cada versión por página; desde ahí se restaura (lo de antes queda guardado) o se duplica como archivo nuevo. Lo ve toda la gente del archivo.
- **Secciones y estado de página** (ADR 0060, formato 1.11): la herramienta Sección (Mayús+S) dibuja una zona con nombre que adopta los marcos que quedan adentro; "Crear sección" y "Quitar la sección" en el clic derecho. Lo de adentro se elige como si estuviera en la página. Con clic derecho (o desde las acciones rápidas) cada página se marca en curso, para revisar, completa o archivada, y una página "---" es un separador.
- **Barra flotante y modos** (ADR 0062): arriba, el nombre del archivo abre el menú (Archivo, Plugins, Ver, idioma); al centro, una barra flotante con las herramientas, el selector **Diseño · Prototipo · Desarrollo · Pizarra** y OBLICUA AI; a la derecha, Compartir y el zoom. Capas y Propiedades son tarjetas flotantes. Cada modo trae sus herramientas y la barra cambia de tamaño. La **Pizarra** es de la página (formato 1.12): lienzo claro con puntos; sus notas, formas y conectores llegan en los próximos hitos.
- **Notas adhesivas** (ADR 0063), en el modo Pizarra: la herramienta Nota (S) crea una nota que ya se escribe y lleva tu nombre; crece con lo escrito; Ctrl/⌘+Enter crea la siguiente al lado; una barra sobre la nota cambia entre siete colores.
- **Formas con texto** (ADR 0064), en el modo Pizarra: cuadrado, círculo, rombo, triángulo, paralelogramo, cilindro, nube y flecha, con el texto centrado adentro. Con la herramienta Forma (R) las ocho formas aparecen a la vista; la forma crece para que entre lo escrito, y una barra sobre ella cambia de forma (sin perder el texto) y de relleno.
- **Conectores** (ADR 0065), en el modo Pizarra: la herramienta Conector (X) une dos objetos arrastrando de uno a otro (aparecen sus cuatro anclajes) y los sigue cuando se mueven. Recto, en codo o curvo, con flecha, triángulo o círculo en cada punta, y texto en el medio con doble clic. Los extremos se arrastran para cambiarlos de objeto. El "+" de cada lado de una nota o forma crea otra igual, conectada.
- **Lapicera, sellos y reacciones** (ADR 0066), en el modo Pizarra: la Lapicera (M) dibuja a mano alzada trazos suavizados, el resaltador marca encima y el borrador se lleva los trazos de una pasada; colores y grosores a la vista. El Sello (E) deja uno de ocho sellos donde se hace clic, con tu nombre; Mayús+clic lanza una reacción que vuela y ven todos.
- **Plantillas de pizarra** (ADR 0067): lluvia de ideas, retrospectiva, diagrama de flujo, mapa mental, mapa de recorrido del usuario y planificación semanal, en la comunidad del Inicio, que ahora filtra entre Todas, Diseño y Pizarra. Abren directo en el modo Pizarra.
- **Temporizador, votación y spotlight** (ADR 0068), en las herramientas de la sesión de la Pizarra: un temporizador que ven todos (con aviso al terminar), votaciones con clic en las notas y formas (resultados a la vista y para dejar en la pizarra) y "Que todos me sigan" para presentar.
- **Listas en el texto** (ADR 0069): con viñetas y numeradas, con niveles. Se empiezan escribiendo "- " o "1. ", con Ctrl/⌘+Mayús+8 y +7 o desde el panel de texto; Enter sigue la lista, Tab y Mayús+Tab cambian el nivel. Las líneas largas quedan alineadas con la primera.
- **Hipervínculos en el texto** (ADR 0061): el campo Vínculo del panel de texto (Ctrl/⌘+K al editar) le pone un vínculo a lo seleccionado o a todo el texto, subrayado. En la vista previa del prototipo se abre con un clic, y HTML y React lo exportan como `<a href>`.
- **Cuenta y nube** (Inicio → "Iniciar sesión"): cuenta propia de Oblicua Canvas, con mail y contraseña, que se crea sin salir del editor (ADR 0057). Los documentos se guardan en la nube y se ven en cualquier computadora, y siguen en el navegador para trabajar sin conexión. Al entrar por primera vez se suben los que ya estaban en el navegador (ADR 0055).
- **Importar una página web** (Archivo → "Importar una página web…"): con una dirección y un ancho (escritorio, tableta o celular), el servidor abre la página y llega como un marco con capas editables: secciones y botones con nombre, textos línea por línea, imágenes, degradados, sombras e íconos como vectores. En Figma hace falta un plugin pago (ADR 0053). En la versión publicada usa el navegador de Cloudflare y pide iniciar sesión (ADR 0056).
- **Buscar y reemplazar** (Ctrl/⌘+F): busca en el contenido de los textos y en los nombres de las capas, en la página o en todas, con o sin mayúsculas y por palabras completas; Enter recorre los resultados y los elige. Reemplazar uno o todos cambia los textos en un solo paso del historial, conservando su estilo.
- **Menú Ver** (en la barra superior): reglas, **modo contornos** (Ctrl/⌘+Y, como en Figma: cada capa como una línea fina, sin rellenos ni recortes), **vista previa de píxeles** (a más del 100 %, el diseño como queda a 1x) y **grilla de píxeles** (Mayús+', desde el 800 %), más el zoom. Rehacer queda en Ctrl/⌘+Mayús+Z.
- **Menú contextual** (clic derecho en el lienzo o en una capa, o Mayús+F10): copiar, cortar, pegar aquí, propiedades, orden, agrupar, auto-layout, componente, ocultar, bloquear, exportar, seleccionar lo igual, la capa de debajo y plugins. Solo muestra lo que se puede usar con esa selección.
- **Seleccionar lo igual** (desde las acciones rápidas): todo lo que tiene el mismo relleno, trazo, efecto, fuente, componente o propiedades, en toda la página. **Invertir la selección** con Ctrl/⌘+Mayús+A. **Copiar y pegar propiedades** con Ctrl/⌘+Alt+C y Ctrl/⌘+Alt+V: rellenos, trazos, efectos, opacidad, radios y estilo de texto, con sus estilos y variables, en un solo paso del historial.
- **Acciones rápidas** (Ctrl/⌘+/, Ctrl/⌘+P o la lupa de arriba): buscan y ejecutan cualquier comando, herramienta, plugin o página, sin tildes y con palabras sueltas ("alin izq"), con su atajo a la vista y las cinco últimas arriba. Solo ofrecen lo que se puede hacer en ese momento.
- La interfaz está en español, portugués de Brasil e inglés.

## Requisitos

- Node.js 26 o posterior
- pnpm 12 (`corepack enable` lo activa con la versión del proyecto)

## Comandos

| Comando                                           | Qué hace                                                                                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                    | Instala las dependencias                                                                                                           |
| `pnpm dev`                                        | Levanta el editor en <http://localhost:5173>                                                                                       |
| `pnpm --filter @oblicua-canvas/sync-server start` | Levanta el servidor de colaboración en `ws://localhost:8787` (con `NODE_ENV=development` o `OBLICUA_SYNC_SECRET`)                  |
| `pnpm build`                                      | Compila el editor para producción                                                                                                  |
| `pnpm test`                                       | Tests unitarios y de integración (Vitest)                                                                                          |
| `pnpm test:coverage`                              | Tests con cobertura (mínimos exigidos en `format`, `core` y `sync`)                                                                |
| `pnpm test:e2e`                                   | Tests de punta a punta en Chromium, Firefox y WebKit (la primera vez: `pnpm --filter @oblicua-canvas/web exec playwright install`) |
| `pnpm bench`                                      | Benchmarks del modelo y del render con 10.000 nodos                                                                                |
| `pnpm bench:fps`                                  | Mide los fps del lienzo con 10.000 nodos en Chromium (con `OBLICUA_FPS_HEADED=1`, con la GPU real)                                 |
| `pnpm lint` / `pnpm fix`                          | Lint y formato con Biome                                                                                                           |
| `pnpm typecheck`                                  | Tipos estrictos en todos los paquetes                                                                                              |
| `pnpm check`                                      | Lint, tipos, tests, límites y licencias juntos                                                                                     |
| `pnpm check:boundaries`                           | Verifica que cada paquete dependa solo de lo permitido                                                                             |
| `pnpm check:licenses`                             | Verifica la política de licencias de las dependencias                                                                              |
| `pnpm check:i18n`                                 | Verifica que los catálogos de idiomas estén al día (compara contra el último commit)                                               |
| `pnpm check:size`                                 | Controla el peso del build contra el presupuesto de carga (requiere `pnpm build`)                                                  |
| `pnpm i18n:extract`                               | Extrae los textos nuevos a los catálogos                                                                                           |
| `pnpm measure:wasm`                               | Mide el peso de los módulos WASM                                                                                                   |
| `pnpm fonts:catalog`                              | Regenera el catálogo de Google Fonts que trae el editor (hace un pedido a fonts.google.com)                                        |

Prueba de estrés de la sincronización (5.000 escenarios de tres pares, unos minutos):

```powershell
$env:OBLICUA_FUZZ_RUNS = '5000'; pnpm exec vitest run --project @oblicua-canvas/sync -t 'tres pares'; $env:OBLICUA_FUZZ_RUNS = $null
```

Regenerar las imágenes de referencia del render después de un cambio intencional (revisalas antes de hacer commit):

```powershell
$env:OBLICUA_UPDATE_SNAPSHOTS = '1'; pnpm exec vitest run --project @oblicua-canvas/renderer; $env:OBLICUA_UPDATE_SNAPSHOTS = $null
```

Actualizar la línea base de fps en la máquina de referencia (abre una ventana de Chromium):

```powershell
$env:OBLICUA_FPS_HEADED = '1'; $env:OBLICUA_FPS_BASE = '1'; pnpm bench:fps; $env:OBLICUA_FPS_HEADED = $null; $env:OBLICUA_FPS_BASE = $null
```

El editor también abre un documento sintético en memoria, que no se guarda, para probar el rendimiento a mano: <http://localhost:5173/?escena=sintetica&nodos=10000>.

## Estructura

```
apps/web             Editor (React + Vite)                     en uso desde H0
apps/sync-server     Servidor de sync (Loro, Docker, Workers)    H19
packages/format      Formato .ocanvas y SDK público               ✓ H1
packages/core        Modelo, comandos, historial, selección     ✓ H1
packages/sync        CRDT (Loro), guardado local, pestañas, red ✓ H2, H19
packages/renderer    Escena, cámara, render, texto, imágenes     ✓ H3, H6, H11
packages/vector      Geometría, redes, pluma, SVG, booleanas    ✓ H3, H4, H8, H12
packages/export      PNG, SVG y PDF (código, más adelante)       ✓ H9, H11, H17
packages/layout      Auto-layout con Taffy (flex y grilla)      ✓ H16, H17
packages/plugin-api  API y sandbox de plugins (QuickJS)         H26
packages/ui          Sistema de diseño de Oblicua
packages/import-web  Páginas web a capas (importar)            ✓ H37
packages/i18n        Idiomas (español, portugués, inglés)
tools/               Controles de CI y mediciones
docs/                Arquitectura, ADRs, formato e identidad visual
```

## Fase 1 cerrada: Oblicua Canvas 0.1.0

El tag `v0.1.0` marca el cierre de la Fase 1 (en local: publicarlo depende de la licencia y de si el repositorio es público). Lo que quedó medido y auditado está en el [ADR 0027](docs/adr/0027-cierre-de-la-fase-1.md); el editor como app de escritorio, en el [informe del spike de Tauri](docs/informes/spike-tauri.md) (solo Windows por ahora).

Pendientes del cierre:

- Spike de Tauri en macOS y Linux (hacen falta máquinas o CI con esos sistemas).
- Push: el repositorio todavía no tiene remoto.
- Publicar la especificación del formato 1.0 y el tag, cuando se decida la licencia.

## Fase 2 cerrada: Oblicua Canvas 0.2.0

El tag `v0.2.0` (local) marca el cierre de la Fase 2: imágenes y efectos, máscaras y booleanas vivas, componentes, variantes y propiedades, variables y estilos, auto-layout con grilla, y exportación PDF. El formato llegó a 1.7 con agregados compatibles. Cambiar un componente con 500 instancias cuesta 1,4 ms. Ver el [ADR 0035](docs/adr/0035-cierre-de-la-fase-2.md) y los ADR 0028 a 0034.

## Fase 3 cerrada: Oblicua Canvas 0.3.0

El tag `v0.3.0` (local) marca el cierre de la Fase 3: colaboración en tiempo real con enlaces, presencia, comentarios, modo desarrollador, exportación de código (HTML, React, Roblox, Unity y Flutter) y prototipado. El formato llegó a 1.10. Ver los ADR 0036 a 0042.

**H19, servidor de sync y compartir** (ver el [ADR 0036](docs/adr/0036-servidor-de-sync-y-compartir.md)):

- **Servidor** (`apps/sync-server`, ver su [README](apps/sync-server/README.md)): salas con el protocolo de Loro, enlaces firmados (lectura o edición, con vencimiento), API HTTP y guardado en disco, con imagen Docker. La versión para Cloudflare Durable Objects compila, pero no está desplegada porque falta la cuenta.
- **Cliente** (`@oblicua-canvas/sync`): `openRemote` conecta el documento sin bloquear y reintenta solo; `openDocument({ room })` abre un enlace (la copia del dispositivo o, si no hay, la baja del servidor); el dispositivo recuerda la sala de cada documento compartido.
- **Editor:** botón Compartir, enlaces `#sala=…&token=…` (el token no llega al servidor del editor), modo solo lectura, estado de la conexión y `VITE_OBLICUA_SYNC_URL` (por defecto `ws://localhost:8787`).
- **Pruebas:** unitarias en `core` y `sync`, y E2E en los tres motores con el servidor de Node levantado por Playwright.

**H20, presencia** (ver el [ADR 0037](docs/adr/0037-presencia.md)): `Presence` en `@oblicua-canvas/sync` (estado por pestaña, agrupado cada 40 ms, renovado cada 4 s y validado), el servidor borra la presencia de quien se desconecta y deja mandarla a quien solo ve, y en el editor hay avatares, cursores, selección ajena y seguir a alguien.

**H21, comentarios** (ver el [ADR 0038](docs/adr/0038-comentarios.md)): `CommentStore` en `@oblicua-canvas/sync`, en un mapa propio del documento Loro (fuera del árbol y del historial); formato 1.8 con `comments`; herramienta Comentar, marcadores, hilos y panel en el editor. Quien solo ve lee los comentarios, pero no comenta (hace falta un permiso "puede comentar").

**H22, modo desarrollador** (ver el [ADR 0039](docs/adr/0039-modo-desarrollador.md)): `nodeCss` en `@oblicua-canvas/export/css` (CSS de una capa con tokens), medidas entre capas, y en el editor el interruptor Diseño/Desarrollo, el panel Inspeccionar y la exportación rápida.

**H23, código** (ver el [ADR 0040](docs/adr/0040-codigo-react-y-html.md)): representación intermedia (`buildUi` en `@oblicua-canvas/export/code`), generadores de HTML + CSS y React verificados con el parser de Rolldown, `codeBindings` (formato 1.9) y la sección Código del panel Inspeccionar.

**H24, Roblox, Unity y Flutter** (ver el [ADR 0041](docs/adr/0041-roblox-unity-flutter.md)): `exportRoblox`, `exportUnity` y `exportFlutter` en `@oblicua-canvas/export/code`, sobre la representación intermedia, que ahora también lleva la caja y las propiedades de cada nodo. Pendiente: compilar la salida con `luau-analyze`, `dart analyze` y Unity en CI.

**H25, prototipado** (ver el [ADR 0042](docs/adr/0042-prototipado.md)): formato 1.10 (`interactions`, `prototypeStart`), sección Prototipo del panel y vista previa con transiciones. Con esto termina la Fase 3.

## Fase 4 (en curso)

**H26, plugins** (ver el [ADR 0043](docs/adr/0043-plugins.md) y la [guía para escribir plugins](docs/plugins/README.md)): sandbox QuickJS-WASM con presupuesto de tiempo (2 s por turno) y de memoria (64 MB); API `oblicua.*` v1 sobre los comandos del núcleo, donde cada turno del plugin es un paso del historial; manifiesto con permisos (`access` de página o documento, `network` para la interfaz); interfaz en un iframe de origen nulo con CSP. En el editor: menú Plugins, importar y administrar, panel flotante y avisos. QuickJS (194 KiB con Brotli) se baja recién al usar un plugin.

**Inicio y OBLICUA AI (2026-12-09):**

- Pantalla de Inicio como la de Figma: "¿Qué vamos a diseñar hoy?" (la idea escrita elige el tamaño y nombra el documento), recientes con miniaturas y una comunidad de plantillas, entre ellas una app de delivery completa con su prototipo.
- **OBLICUA AI** (ver el [ADR 0045](docs/adr/0045-oblicua-ai.md)): botón "Usar OBLICUA AI" abajo en el centro del lienzo. Con la clave de la cuenta se generan imágenes (con el costo a la vista y confirmación por encima de 50 créditos), se colocan o se usan como relleno, y se varían. Pasa por el servidor de Oblicua Canvas, que tiene que estar corriendo. Quitar fondo espera a que OBLICUA AI tenga ese motor.

**Prioridades del equipo (2026-12-08):** antes de seguir con funciones, pulir el diseño de la interfaz, cambiarle el nombre al producto y subir el código a un repositorio privado de GitHub.

- H27 (importación de Figma) está en pausa: el núcleo (`@oblicua-canvas/import`) y el diálogo están escritos y probados, guardados en `git stash` ("H27 en pausa").
- H28 (Penpot) se saltea. H29 (bibliotecas compartidas) queda para después. H30 (app de escritorio) y H31 (formato compartido) se hacen cuando el editor esté probado.

**Colaboración, mapas por id (2026-12-09, ver el [ADR 0046](docs/adr/0046-variables-y-estilos-por-id.md)):** en Loro, las variables, las colecciones (con sus modos), los estilos y las propiedades de componente se guardan como mapas por id, con el último escritor ganando por elemento y por campo, y una lista movible para el orden. Dos personas que crean variables, modos, estilos o propiedades a la vez conservan las dos cosas, y renombrar una variable no pisa sus valores. El formato no cambia; los documentos guardados antes se pasan solos la primera vez que se editan. El fuzzing ahora también prueba variables y estilos, y encontró un detalle del modelo que quedó arreglado: deshacer el primer estilo aplicado a una capa dejaba la clave `styleIds` vacía.

**Pendientes externos de H19:** desplegar el servidor (cuenta de Cloudflare, o un dominio con TLS para el de Node) y, antes de exponerlo públicamente, cuentas y cuotas para crear salas.

### Para retomar en otra sesión

**P1 de la [investigación de Figma](docs/informes/investigacion-figma.md) (2026-12-09, rama `feat/p1-figma`):** hechos H32 (acciones rápidas), H33 (seleccionar lo igual y propiedades), H34 (menú contextual), H35 (contornos y píxeles), H36 (buscar y reemplazar), H37 (importar páginas web; la landing de OBLICUA AI sale casi idéntica) y H38 (cuentas y documentos en la nube; desde el 2026-12-11 con cuenta propia, ADR 0057). El 2026-12-10 se publicó en Cloudflare (ADR 0054): https://oblicua-canvas.oblicua-canvas-sync-server.workers.dev, con cuentas (ADR 0055) e importar páginas web también ahí (ADR 0056). El 2026-12-11 el Inicio sumó renombrar, duplicar, favoritos, papelera y proyectos (ADR 0058) y el editor, el historial de versiones (ADR 0059) las secciones con el estado de página (ADR 0060, formato 1.11) y los hipervínculos (ADR 0061). El 2026-12-13 llegaron las listas en el texto (ADR 0069): P1 está completo. La licencia quedó resuelta en el ADR 0047.

**Hecha: la Pizarra** (como FigJam, pero como un modo del mismo editor; [plan](docs/informes/plan-pizarra.md), formato 1.12). W1 barra flotante y modos (ADR 0062), W2 notas (0063), W3 formas con texto (0064), W4 conectores (0065), W5 lapicera, sellos y reacciones (0066), W6 plantillas (0067) y W7 temporizador, votación y spotlight (0068). Pendiente chico: el codo de los conectores no esquiva objetos (las secciones blancas y los sellos pegados llegaron con el ADR 0070). Lo que sigue en general: P2 y el MCP de Oblicua Canvas.

**Arreglos rápidos de la interfaz** (revisión del 2026-12-11): hechos el 2026-12-13 (ADR 0070): secciones detrás de lo que tocan, texto nuevo legible sobre el lienzo oscuro, línea, polígono, estrella e imagen en un botón de formas, el banner del Inicio compacto con archivos; el zoom arriba y OBLICUA AI en la barra ya venían del ADR 0062.

**Diseño nuevo del editor (2026-12-14, con un mockup del equipo hecho con ChatGPT):** la Pizarra como espacio aparte (ADR 0074), la estructura con modos arriba y herramientas abajo (0075), el panel de Recursos (0076), imágenes livianas y zoom simple (0077), y el zoom que se despliega y el arrastre en todos los campos numéricos (0078); el Inicio nuevo con tarjetas de crear, Recientes en cuadrícula o lista, Plantillas destacadas y Configuración (0079). Pendientes del diseño: fotos de stock en Recursos (elegir un proveedor), arrastrar recursos al lienzo, el nombre de la capa con su variante arriba del panel derecho. **Iconify ya está en Recursos (0081)** y el nombre del archivo se edita con un clic (0080). La **IA gratis con topes** corrige y traduce textos y crea imágenes con Cloudflare Workers AI (0082). El 2026-12-19 se arregló que crear un diseño abriera al 1 % de zoom y que recargar enseguida perdiera lo último (0083); los recursos se arrastran al lienzo (0084) y los agentes ven capturas con `get_screenshot` (0085). El 2026-12-20, volver al Inicio antes de que cargue el lienzo ya no deja la tarjeta sin miniatura (0083). También el 2026-12-20 llegaron los **avisos de comentarios**: la campanita en el Inicio y en el editor, y las menciones con @ (0086). El 2026-12-22, **plugins incluidos para todos** en Recursos (0087; ya son 30). El 2026-12-24: proyectos fijados en el Inicio y **nombrar capas con la IA** (0088), los paneles ya no traban al escribir (0089), y el **auto-layout, la grilla y los alineamientos como en Figma** (0090), con los espacios que se arrastran en el lienzo (0091), y las **guías de columnas, filas y cuadrícula** (0092, formato 1.13). Siguen las fotos (falta la clave de Pexels) y los plugins de terceros: [plan](docs/informes/plan-ia-recursos-plugins.md).

**Lo que falta** (lista completa al 2026-12-10, por prioridad; se actualiza al terminar cada cosa):

1. **Para usarlo todos los días (urgente):**
   - **Recuperar la contraseña y confirmar el mail:** las cuentas propias (ADR 0057) todavía no mandan correos; hace falta un servicio de mail.
   - **Inicio:** el rediseño y la organización de archivos están hechos (2026-12-11, ADR 0058). Faltan:
     - arrastrar una tarjeta a un proyecto del costado;
     - más plantillas en la comunidad;
     - un logo propio de Oblicua Canvas (hoy se usa el símbolo de Oblicua sin fondo).
   - **Dominio propio**, en vez de `oblicua-canvas.oblicua-canvas-sync-server.workers.dev`.
   - **Términos de uso revisados** antes de compartirlo con otras personas (hoy son un borrador).
2. **P1 completo** (2026-12-13): la última función, las listas en el texto, está en el ADR 0069.
3. **P2, funciones de editor profesional** ([informe](docs/informes/investigacion-figma.md) §5):
   - slots en los componentes;
   - ramas con revisión visual de cambios y fusión;
   - "listo para desarrollo" con comparación de cambios en el modo desarrollador;
   - constructor de formas, grosor variable y texto sobre un camino;
   - revisión de diseños (contraste, tamaños táctiles, uso de variables);
   - **el MCP de Oblicua Canvas** (detallado más abajo).
4. **Integraciones a medio hacer:**
   - **OBLICUA AI:**
     - probarlo con una clave real;
     - quitar fondo (falta el motor en OBLICUA AI);
     - video, audio y 3D;
     - variar imágenes propias (el MCP de OBLICUA todavía no deja subirlas).
   - **Importar de Figma (H27):** el núcleo y el diálogo están en `git stash` ("H27 en pausa"). Falta pasarlo por el renombrado (`@oblik/*` → `@oblicua-canvas/*`), conectarlo al menú Archivo y probarlo con un token real.
   - **Bibliotecas compartidas (H29):** componentes, estilos y variables publicados y usados en otros archivos, con avisos de actualización.
   - **Importar páginas web mejor:** inferir auto-layout desde el flex y el grid de CSS, y reconocer componentes que se repiten.
5. **Errores conocidos:**
   - `files.spec.ts` (guardar y volver a abrir) a veces falla con toda la suite y pasa sola (esperando el diálogo de archivos).
   - En WebKit, `home.spec.ts` "un diseño con tamaño…" falla (no aparece la miniatura del archivo reciente); ya fallaba antes de la Pizarra. Otras de WebKit fallan de vez en cuando y pasan al repetirlas.
   - Los emojis y los símbolos fuera de la fuente del texto (◦, ▪, ⭐…) salen como un cuadrado rayado en el lienzo: la fuente de reemplazo no se dibuja bien en CanvasKit. Por eso los sellos usan íconos y las viñetas, •/–.
   - 6 avisos de lint: 1 en el spike de Tauri y 5 en `app.css` (`noDescendingSpecificity`): son falsos positivos entre componentes distintos (`.ai-launcher svg` contra `.layer-row__chevron svg`).
   - Corregidos el 2026-12-11: "Ver todo" y la miniatura ya no cuentan lo que un marco recorta; al abrir un documento, cuando cargan sus fuentes, se reacomodan los textos automáticos y el auto-layout (sin entrar en el historial, y sin medir los de una fuente que falta); lo publicado ya no dice "Versión de desarrollo".
6. **Calidad e infraestructura:**
   - unir `feat/p1-figma` a `main` (está subida, sin pull request);
   - publicar desde el CI al unir a `main`, en vez de a mano (ADR 0054);
   - correr los E2E en Firefox y WebKit (los últimos fueron solo en Chromium);
   - compilar las exportaciones de Roblox, Unity y Flutter en el CI;
   - revisar que el CI de GitHub corra en el repositorio privado;
   - medir la memoria del servidor publicado con documentos grandes.
7. **P3, más adelante o como productos aparte:**
   - línea de tiempo de animación y exportación a video;
   - modificadores de transformación (repeticiones) y rellenos de patrón;
   - IA sobre el diseño: renombrar capas, contenido realista, primer borrador;
   - breakpoints con multi-edición;
   - pizarra, presentaciones o sitios como tipos de archivo nuevos.
8. **Decisiones del equipo:**
   - logo de Oblicua Core en SVG;
   - las tres excepciones de licencia de herramientas de build;
   - horas por semana de cada integrante;
   - después: la app de escritorio (H30) y el formato compartido con la suite (H31).

El MCP de Oblicua Canvas (para que Claude y otros agentes diseñen en el editor, como el MCP de Figma). Corre **en el servidor de sync** (opción A, aprobada el 2026-12-13); el plan y sus hitos están en [docs/informes/plan-mcp.md](docs/informes/plan-mcp.md). **M1 (base y lectura) está hecho** (ADR 0071): ruta `/mcp` con el token de un enlace, herramientas de lectura y "Conectar un agente (MCP)" en Compartir. **M2 (editar) está hecho** (ADR 0072): crear, cambiar, mover, agrupar y borrar capas, instancias y páginas, con auto-layout real y textos de medida aproximada; se ve en vivo y el agente aparece en la presencia. **M3 está hecho** (ADR 0073): notas, formas con texto y conectores de la Pizarra, comentarios, prototipo y exportación a código. Sigue **M4 (capturas y SVG)**. Lo que se busca en total:

- **Leer:**
  - documentos del dispositivo o de una sala, páginas y árbol de capas;
  - propiedades de una capa;
  - captura PNG de un marco o una selección (M4: evaluar el navegador de Cloudflare, porque el servidor no tiene el motor del lienzo);
  - componentes, variables y estilos.
- **Editar:**
  - crear, cambiar, mover, agrupar y borrar capas, y escribir textos;
  - auto-layout, estilos y variables;
  - componentes e instancias.

  Todo por los comandos del núcleo, reutilizando la fachada de la API de plugins v1. Cada pedido es un paso del historial y se sincroniza.
- **Código:** exportar a React, HTML + CSS, Flutter, Roblox y Unity; CSS y tokens de una capa (de diseño a código), y crear capas a partir de una descripción o de HTML (de código a diseño).
- **Crear:**
  - documentos desde una idea o una plantilla;
  - pantallas con tamaños de dispositivo;
  - imágenes con OBLICUA AI.
- **Colaborar:** leer y responder comentarios; leer los flujos del prototipo.
- **Cómo se conecta:** MCP por HTTP en el servidor de Oblicua Canvas, con un enlace o token de la sala como permiso (lectura o edición), y una habilidad para Claude Code.

- **Estado del repositorio (2026-12-13):** `main` está subido a `origin`, y P1, la Pizarra y la publicación están en la rama `feat/p1-figma`, sin unir. Todo está subido (hasta `ac3fd5a`), y el 2026-12-13 se volvió a publicar el editor en Cloudflare (el servidor no cambió desde el 2026-12-11). El repositorio es [oblicuastudio/Oblicua-Canvas](https://github.com/oblicuastudio/Oblicua-Canvas) (privado) y todo está ahí, menos H27, que está en `git stash` ("H27 en pausa"; al recuperarlo hay que pasarlo por el renombrado: `@oblik/*` → `@oblicua-canvas/*`). Último tag: `v0.3.0`.
  - Hecho después de H26: pulido de la interfaz (opciones con íconos, ventanas y comentarios arrastrables, tamaños de marco), Alt + arrastrar en capas chicas y el renombrado a **Oblicua Canvas** (paquetes `@oblicua-canvas/*`, archivos `.ocanvas`, API de plugins `oblicua.*`, variables `OBLICUA_*`). Las claves locales del navegador (IndexedDB, localStorage) conservan el nombre `oblik` a propósito, para no perder lo guardado.
  - Después: Inicio con comunidad de plantillas (`f27f0c8`, `84b4b8a`) e integración con OBLICUA AI (`c434c76`, ADR 0045).
  - Después: variables, estilos y propiedades de componente como mapas por id en Loro (ADR 0046).
  - `pnpm check` da 6 avisos de lint: 5 en `app.css` (falsos positivos) y 1 en el spike de Tauri. `pnpm check:size` da 384 KiB de carga inicial (64 %); el WASM de QuickJS se informa aparte, en diferido.
  - 692 tests unitarios y 146 E2E en Chromium en verde (2026-12-12). Con toda la suite E2E en paralelo, a veces fallan por carga `files.spec.ts` y la miniatura de `home.spec.ts`; pasan solos. `files.spec.ts` (guardar y volver a abrir) a veces falla con toda la suite en paralelo y pasa sola. Los E2E levantan solos el editor y el servidor de sync; con los tres motores en paralelo a veces falla uno por carga, y pasa al correrlo solo.
  - Antes de commitear, correr `pnpm lint` solo (sin tuberías que escondan el código de salida).
- **Para empezar:** `pnpm install`, `pnpm dev` y, para la colaboración, `NODE_ENV=development pnpm --filter @oblicua-canvas/sync-server start` (en PowerShell: `$env:NODE_ENV='development'; pnpm --filter @oblicua-canvas/sync-server start`).
- **Forma de trabajo:** el núcleo (`packages/*`) lo hago yo; las interfaces y las piezas bien delimitadas, subagentes Sonnet 5.5 (alto) con un brief cerrado. Lo suyo se revisa y se vuelve a probar antes de cada commit.
- **Cómo está hecho:** las decisiones de cada hito están en `docs/adr/` (0028 a 0035 para la Fase 2, 0036 a 0042 para la Fase 3, 0043 para los plugins). El formato está documentado en `docs/formato/README.md` (versión 1.12).

## Forma de trabajo

- Un hito a la vez, con tests en verde, un resumen corto y **un commit por hito**.
- Desde H11 los hitos se encadenan sin esperar aprobación (pedido del equipo, 2026-12-07); lo que necesita recursos externos queda anotado como pendiente. Desde H14, partes bien delimitadas (sobre todo interfaces) las hacen subagentes, y se revisan antes de cada commit.
- **El comportamiento del editor sigue a Figma.** Solo se consultan las decisiones que Figma no resuelve: licencias, privacidad y red, cambios al formato, presupuestos.
- Cada decisión importante se registra como ADR en `docs/adr/`.
- Los textos se escriben en español (fuente) y se traducen con `pnpm i18n:extract`.

## Decisiones pendientes

Ver la sección 10 de la [arquitectura](docs/arquitectura.md):

- Cuántas horas por semana tiene cada integrante, para calibrar el calendario.
- Aprobar las tres excepciones de licencia de herramientas de build que siguen pendientes (`tools/license-exceptions.json`). La de axe, solo para pruebas, se aprobó en H5.
- Logo de Oblicua Core en SVG (hoy es un recorte raster).

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Especificación del formato `.ocanvas`](docs/formato/README.md)
- [Decisiones (ADR)](docs/adr/README.md)
- [Dirección visual](docs/identidad-visual.md)
- [Contexto para ChatGPT](docs/README-para-ChatGPT.md): el proyecto explicado para pedir ayuda con la parte visual
- [Investigación de Figma: funciones y oportunidades](docs/informes/investigacion-figma.md)
- [Plan de la Pizarra (como FigJam)](docs/informes/plan-pizarra.md)

## Licencia

Código privado, todos los derechos reservados ([LICENSE](LICENSE)). La app es **gratis para uso personal y no comercial**; el uso comercial se definirá más adelante. Ver el [ADR 0047](docs/adr/0047-licencia-uso-personal-gratis.md) y el [borrador de los términos de uso](docs/legal/terminos-de-uso.md), que falta revisar antes de publicar.
