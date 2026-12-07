# Oblik

Editor de diseño de interfaces de **Oblicua Core**: local-first, con formato abierto, render nativo vía WebAssembly y colaboración en tiempo real basada en CRDT.

## Estado

| Hito   | Contenido                                                           | Estado                                                         |
| ------ | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| H0     | Fundaciones del monorepo, sistema de diseño, idiomas, CI            | ✓ `424fd64`                                                    |
| H1     | Formato `.oblik` (esquema, JSON Schema, SDK) y modelo del documento | ✓ `533055f`                                                    |
| H2     | Sincronización local con Loro, guardado en el dispositivo, pestañas | ✓ `14e3a8b`                                                    |
| H3     | Lienzo y render con CanvasKit                                       | ✓ `99d35f7`                                                    |
| H4     | Selección y transformación                                          | ✓ `dabd524`                                                    |
| H5     | Paneles, alineación y guías                                         | ✓ `72da8ca`                                                    |
| **H6** | **Texto I: render y propiedades**                                   | **Siguiente**                                                  |
| H7–H10 | Resto de la Fase 1                                                  | Ver el [plan por hitos](docs/arquitectura.md#9-plan-por-hitos) |

**Qué se puede hacer hoy en el editor:**

- El documento se abre solo: el último usado en este dispositivo, o uno nuevo.
- El lienzo dibuja el documento con CanvasKit sobre WebGL2 (o por CPU si no hay WebGL): marcos, rectángulos, elipses, polígonos, estrellas, líneas y vectores, con rellenos sólidos y gradientes, trazos, radios, opacidad, modos de fusión y recorte. Los textos se ven como bloques hasta H6.
- Con Marco (F), Rectángulo (R), Elipse (O) o Texto (T) se crea arrastrando (Mayús: cuadrado; Alt: desde el centro) o con un clic (tamaño por defecto). La forma queda dentro del marco que está debajo.
- Con Mover (V): un clic elige, Mayús+clic suma o quita, Ctrl/⌘+clic elige dentro de grupos y marcos, el doble clic entra un nivel y arrastrar en el vacío dibuja un rectángulo de selección. Arrastrar mueve (Mayús: un solo eje; Alt: una copia) y soltar sobre un marco lo mete adentro.
- La selección tiene manijas para redimensionar (Mayús: en proporción; Alt: desde el centro) y se rota desde afuera de una esquina (Mayús: de a 15°). Mover, redimensionar y crear se ajustan a los bordes y centros de los objetos cercanos, con guías.
- Las flechas empujan la selección (10 px con Mayús); Ctrl/⌘+D duplica; Ctrl/⌘+C, X y V copian, cortan y pegan, también entre pestañas y documentos. Con el lienzo enfocado: Tab recorre las capas, Enter entra a los hijos (o crea la forma de la herramienta activa en el centro) y Mayús+Enter sube al contenedor. Ctrl/⌘+/ muestra todos los atajos.
- Navegación: la rueda o el trackpad desplazan; Ctrl/⌘ + rueda o pellizcar hacen zoom; espacio + arrastrar, el botón del medio o la Mano (H) también desplazan. Ctrl + y Ctrl − acercan y alejan, Mayús+0 vuelve al 100 %, Mayús+1 muestra todo y Mayús+2 la selección. Con el lienzo enfocado y sin selección, las flechas desplazan.
- Panel de capas: árbol accesible y virtualizado que se despliega hasta la selección, reordenar arrastrando (o con Ctrl/⌘+[ y ]), renombrar (doble clic o F2), ocultar y bloquear. Páginas: agregar, elegir, renombrar, eliminar y reordenar.
- Panel de propiedades: alinear y distribuir, posición, tamaño y rotación, opacidad, modo de fusión, recorte, radios (también por esquina), rellenos y trazos con gradientes, y valores "Mixto" con varias capas. Los campos aceptan flechas y arrastrar su etiqueta.
- Selector de color con área, matiz y opacidad, y campos HEX y OKLCH.
- Reglas (Mayús+R) y guías: se arrastran desde las reglas, se guardan en la página y las formas se ajustan a ellas.
- Ctrl+Z deshace (cada arrastre es un solo paso), Ctrl+Mayús+Z o Ctrl+Y rehace, Supr elimina y Esc quita la selección o cancela el arrastre en curso.
- Todo se guarda en el dispositivo (IndexedDB) y se sincroniza entre pestañas del mismo navegador.
- La interfaz está en español, portugués de Brasil e inglés.

## Requisitos

- Node.js 26 o posterior
- pnpm 12 (`corepack enable` lo activa con la versión del proyecto)

## Comandos

| Comando                  | Qué hace                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`           | Instala las dependencias                                                                                                  |
| `pnpm dev`               | Levanta el editor en <http://localhost:5173>                                                                              |
| `pnpm build`             | Compila el editor para producción                                                                                         |
| `pnpm test`              | Tests unitarios y de integración (Vitest)                                                                                 |
| `pnpm test:coverage`     | Tests con cobertura (mínimos exigidos en `format`, `core` y `sync`)                                                       |
| `pnpm test:e2e`          | Tests de punta a punta en Chromium, Firefox y WebKit (la primera vez: `pnpm --filter @oblik/web exec playwright install`) |
| `pnpm bench`             | Benchmarks del modelo y del render con 10.000 nodos                                                                       |
| `pnpm bench:fps`         | Mide los fps del lienzo con 10.000 nodos en Chromium (con `OBLIK_FPS_HEADED=1`, con la GPU real)                          |
| `pnpm lint` / `pnpm fix` | Lint y formato con Biome                                                                                                  |
| `pnpm typecheck`         | Tipos estrictos en todos los paquetes                                                                                     |
| `pnpm check`             | Lint, tipos, tests, límites y licencias juntos                                                                            |
| `pnpm check:boundaries`  | Verifica que cada paquete dependa solo de lo permitido                                                                    |
| `pnpm check:licenses`    | Verifica la política de licencias de las dependencias                                                                     |
| `pnpm check:i18n`        | Verifica que los catálogos de idiomas estén al día (compara contra el último commit)                                      |
| `pnpm check:size`        | Controla el peso del build contra el presupuesto de carga (requiere `pnpm build`)                                         |
| `pnpm i18n:extract`      | Extrae los textos nuevos a los catálogos                                                                                  |
| `pnpm measure:wasm`      | Mide el peso de los módulos WASM                                                                                          |

Prueba de estrés de la sincronización (5.000 escenarios de tres pares, unos minutos):

```powershell
$env:OBLIK_FUZZ_RUNS = '5000'; pnpm exec vitest run --project @oblik/sync -t 'tres pares'; $env:OBLIK_FUZZ_RUNS = $null
```

Regenerar las imágenes de referencia del render después de un cambio intencional (revisalas antes de hacer commit):

```powershell
$env:OBLIK_UPDATE_SNAPSHOTS = '1'; pnpm exec vitest run --project @oblik/renderer; $env:OBLIK_UPDATE_SNAPSHOTS = $null
```

Actualizar la línea base de fps en la máquina de referencia (abre una ventana de Chromium):

```powershell
$env:OBLIK_FPS_HEADED = '1'; $env:OBLIK_FPS_BASE = '1'; pnpm bench:fps; $env:OBLIK_FPS_HEADED = $null; $env:OBLIK_FPS_BASE = $null
```

El editor también abre un documento sintético en memoria, que no se guarda, para probar el rendimiento a mano: <http://localhost:5173/?escena=sintetica&nodos=10000>.

## Estructura

```
apps/web             Editor (React + Vite)                     en uso desde H0
packages/format      Formato .oblik y SDK público               ✓ H1
packages/core        Modelo, comandos, historial, selección     ✓ H1
packages/sync        CRDT (Loro), guardado local, pestañas      ✓ H2
packages/renderer    Escena, cámara y render con CanvasKit      ✓ H3
packages/vector      Geometría de formas, redes y hit-testing   H3, H4 (edición en H8)
packages/export      PNG, SVG, PDF y generación de código       H9
packages/layout      Auto-layout con Taffy                      Fase 2
packages/plugin-api  API y sandbox de plugins                   Fase 4
packages/ui          Sistema de diseño de Oblicua
packages/i18n        Idiomas (español, portugués, inglés)
tools/               Controles de CI y mediciones
docs/                Arquitectura, ADRs, formato e identidad visual
```

## Próximo hito: H6, texto I: render y propiedades

El plan de H6 ya está armado. **Falta una sola decisión** antes de escribir código: de dónde se descargan las fuentes de Google (ver abajo).

Qué entrega, todo con el comportamiento de Figma:

- **Texto real en el lienzo** con SkParagraph de CanvasKit (HarfBuzz e ICU), en lugar de los bloques actuales.
  - Formas de letras y cortes de línea correctos, también en texto bidireccional (árabe, hebreo).
  - Acentos y ñ.
  - Alineación horizontal y vertical, subrayado y tachado, y mayúsculas, minúsculas o tipo título.
  - Los gradientes también se aplican al texto.
- **Fuentes**, con un selector con buscador:
  - Las que ya trae la interfaz (Manrope, Montserrat y JetBrains Mono), sin sumar peso a la carga.
  - El catálogo de Google Fonts, que se descarga bajo demanda y queda guardado para usar sin conexión.
  - Las fuentes instaladas en el equipo, en Chrome y Edge (Local Font Access, con permiso del navegador).
  - Si falta una fuente, el texto se dibuja con una de reemplazo y el panel avisa "Fuente no disponible".
- **Panel de texto:** familia, peso (también de fuentes variables), tamaño, interlineado, espaciado entre letras, alineación, decoración, mayúsculas y minúsculas, y tamaño automático (ancho y alto, solo alto, o fijo).
- **El tamaño de los textos automáticos se guarda en el documento**, en el mismo paso del historial que el cambio: así el archivo se puede leer sin un motor de texto (principio 3 de la arquitectura). Para eso, `core` recibe un puerto de medición de texto que implementa el renderer. Solo se vuelve a medir cuando se edita ese texto.
- **Ajustes a Figma que dependían del texto:**
  - Números de distancia en las guías inteligentes.
  - Nombre de los marcos de primer nivel sobre el lienzo, que se eligen haciendo clic en el nombre. Arrastrar en el fondo de un marco con contenido dibuja un rectángulo de selección. Esto revisa la regla de clic del ADR 0021.
- **Calidad:** snapshots de texto (acentos, ñ, bidireccional, alineaciones, tamaño automático), medición en caché con sus tests, E2E y ADR 0023.

Fuera de H6: escribir y editar el texto en el lienzo (cursor, IME, estilos por tramo) es H7.

**Decisión pendiente: de dónde se descargan las fuentes de Google.** Implica pedidos a terceros: el servidor ve la IP de la persona.

- **a) Fontsource por jsDelivr (recomendado).** Es el mismo proyecto de las fuentes que ya usa la interfaz. Los archivos son WOFF2 con licencia OFL. El catálogo va incluido en la app como un JSON chico, así que buscar no hace pedidos; solo se descarga la fuente que se usa.
- **b) La API de Google Fonts.** Es la fuente oficial, pero entrega la IP a Google y hay que interpretar su CSS para encontrar los archivos.
- **c) Sin Google Fonts en H6.** Solo fuentes incluidas y del equipo; el catálogo se suma más adelante.

Ya verificado:

- CanvasKit dibuja párrafos con fuentes **WOFF2**, incluidas las variables (eje `wght`). No hace falta convertirlas a TTF: se pueden usar los mismos archivos que descarga la interfaz.
- El build por defecto de CanvasKit incluye `ParagraphBuilder`, `TypefaceFontProvider` y `FontCollection`.
- Las fuentes de Fontsource vienen divididas por alfabeto (latin, latin-ext, cyrillic…). Para no dejar caracteres sin dibujar, hay que registrar cada parte como una familia propia y pasarlas juntas en `fontFamilies`.

Puntos de partida en el código:

- Los textos hoy se dibujan como bloques (`textPlaceholder` en `packages/renderer/src/scene/build.ts`). La escena y el backend CanvasKit (`packages/renderer/src/canvaskit/`) son donde entra el párrafo.
- `TextStyle` del formato ya tiene todos los campos (`packages/format/src/schema/text.ts`).
- El panel de propiedades (`apps/web/src/panels/properties/`) suma una sección de texto con los mismos campos numéricos y selects.
- El overlay del renderer (`Renderer.setOverlay`) es donde van los números de las guías y los nombres de los marcos.

## Forma de trabajo

- Un hito a la vez, con tests en verde, un resumen corto y **un commit por hito**.
- Antes de cada hito se presenta el plan y se espera la aprobación.
- **El comportamiento del editor sigue a Figma.** Solo se consultan las decisiones que Figma no resuelve: licencias, privacidad y red, cambios al formato, presupuestos.
- Cada decisión importante se registra como ADR en `docs/adr/`.
- Los textos se escriben en español (fuente) y se traducen con `pnpm i18n:extract`.

## Decisiones pendientes

Ver la sección 10 de la [arquitectura](docs/arquitectura.md):

- Licencia de Oblik.
- Si el repositorio es público.
- Cuántas horas por semana tiene cada integrante, para calibrar el calendario.
- Aprobar las tres excepciones de licencia de herramientas de build que siguen pendientes (`tools/license-exceptions.json`). La de axe, solo para pruebas, se aprobó en H5.
- Logo de Oblicua Core en SVG (hoy es un recorte raster).

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Especificación del formato `.oblik`](docs/formato/README.md)
- [Decisiones (ADR)](docs/adr/README.md)
- [Dirección visual](docs/identidad-visual.md)

## Licencia

Pendiente de definir (ver la sección 10 de la arquitectura). Hasta entonces, el código no tiene licencia de uso pública.
