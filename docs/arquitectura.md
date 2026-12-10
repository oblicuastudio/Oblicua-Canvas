# Oblicua Canvas: documento de arquitectura

|              |                                                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Versión**  | 0.2                                                                                                                                                                        |
| **Fecha**    | 4 de diciembre de 2026                                                                                                                                                     |
| **Producto** | Oblicua Canvas, editor de diseño de interfaces de Oblicua Core                                                                                                             |
| **Estado**   | Aprobada el 4 de diciembre de 2026. Las decisiones abiertas de la sección 10 siguen pendientes. Las decisiones están registradas como ADR en [`docs/adr/`](adr/README.md). |

---

## 0. Resumen

Oblicua Canvas es un editor de interfaces **local-first**, con **formato abierto**, **render nativo vía WebAssembly** y **colaboración CRDT desde el primer día**. Lo construyen tres personas, sin presupuesto, con lanzamiento en 2028. La arquitectura se elige para esas restricciones: TypeScript para la lógica del producto, y WebAssembly ya existente y probado para las partes pesadas (render, CRDT, layout). Así evitamos escribir motores propios antes de tiempo.

### Decisiones clave

| Área            | Decisión                                                                                     | Alternativa descartada (por ahora)     | Por qué, en una línea                                                                          |
| --------------- | -------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Lenguaje        | TypeScript estricto; Rust solo si un benchmark lo exige                                      | Núcleo en Rust/C++ como Figma o Penpot | Tres personas iteran más rápido en TS; lo pesado ya viene en WASM.                             |
| CRDT            | **Loro** (`loro-crdt` 1.20, MIT)                                                             | Yjs 13/14, Automerge 3                 | Trae un árbol con movimiento concurrente seguro, que es justo el problema de las capas.        |
| Modelo vs. CRDT | El modelo en memoria vive en `core` (JS); el CRDT es un adaptador en `sync`                  | Usar el CRDT como modelo               | Lecturas rápidas sin cruzar a WASM; `core` puro, testeable y cambiable.                        |
| Render          | **CanvasKit** (Skia, 0.42, BSD-3) sobre WebGL2                                               | Vello, WebGPU propio                   | Motor completo y probado (texto, filtros, PathOps); corre en Node para tests y exportación.    |
| WebGPU          | Línea de investigación en 2027; WebGL2 es el render de lanzamiento                           | Arrancar en WebGPU                     | CanvasKit no publica build WebGPU y Linux todavía no tiene WebGPU estable.                     |
| Layout          | **Taffy** (Flexbox + Grid + Block) vía WASM                                                  | Yoga 3                                 | Implementa Grid y se testea contra Chrome, así lo diseñado coincide con el HTML/CSS exportado. |
| Vectores        | Modelo de **red vectorial** desde la v1 del formato; booleanas con Skia PathOps              | Paths SVG y migrar después             | Un path es un caso particular de red: evitamos una migración del formato.                      |
| Formato         | `.ocanvas` = ZIP con JSON documentado (JSON Schema) + assets; variante `.ocanvas.json` plana | JSON único con imágenes en base64      | Abierto y legible, sin inflar el archivo con imágenes.                                         |
| Plugins         | Sandbox **QuickJS-WASM** + UI en iframe aislado; se confirma con un spike en Fase 4          | SES (Penpot), Worker con API asíncrona | Mayor aislamiento con API síncrona; es el camino al que llegó Figma.                           |
| Escritorio      | **Tauri 2** con spike temprano en las 3 plataformas                                          | Electron                               | Binarios chicos. El riesgo de WebKitGTK en Linux se mide temprano.                             |
| UI              | React 19 + Vite 8 + React Aria Components + Lingui (ICU)                                     | Radix + i18next                        | La mejor base gratuita de accesibilidad e internacionalización.                                |

### Qué necesito que aprueben

1. Las decisiones de la tabla (o sus cambios).
2. El plan de hitos de la Fase 1 (sección 9).
3. Las decisiones abiertas de la sección 10, sobre todo **la licencia de Oblicua Canvas** y **si el repositorio es público desde el principio**.

---

## 1. Contexto y restricciones

**Visión** (resumida del encargo): local-first y offline; formato `.ocanvas` abierto con SDK; 60 fps con más de 10.000 nodos; diseño = código (exportar a React/HTML+CSS, Flutter, Roblox Luau, Unity); colaboración en tiempo real con CRDT; API de plugins estable; sin cobro por asiento, con foco en Latinoamérica.

**Restricciones que condicionan todo:**

- **Equipo de tres, sin presupuesto.** No hay infraestructura paga ni licencias comerciales. Cada componente propio tiene que justificarse frente a uno existente.
- **Solo dependencias con licencia permisiva** (MIT, Apache-2.0, BSD, ISC y similares). Ver la sección 7.
- **Lanzamiento en 2028.** Son unos 20 meses desde enero de 2027. El alcance de las cuatro fases es más grande que ese tiempo (ver riesgos), así que el plan prioriza lo que hace al producto _usable y distinto_.

**Antecedentes que estudiamos** (como referencia de diseño, sin copiar código salvo el que sea MIT/Apache y con atribución):

- **Figma:** modelo multiusuario con servidor autoritativo y propiedades con último-escritor-gana (inspirado en CRDT, pero no CRDT); plugins en QuickJS compilado a WASM tras un fallo de seguridad del sandbox anterior; migró su render de WebGL a WebGPU en 2025.
- **Penpot** (MPL-2.0, _no_ reutilizamos su código): reemplazó su render SVG por un motor en Rust + Skia compilado a WASM, con tiles y descarte por viewport; sus plugins usan iframes y SES.
- **OpenPencil** (MIT): editor abierto reciente sobre CanvasKit + Tauri. Valida el stack. Abre `.fig` por ingeniería inversa, algo que nosotros evitamos (ver 4.14).
- **Graphite** (Apache-2.0, Rust + Vello) y **Grida** (redes vectoriales): referencias para vectores y render por GPU.

---

## 2. Principios de arquitectura

1. **Todo cambio es un comando.** Herramientas, atajos, paneles, plugins y tests escriben solo con comandos. Eso da historial, sincronización, macros y una futura integración con IA sin rutas paralelas.
2. **`core` no conoce el mundo.** Sin DOM, sin CanvasKit, sin Loro. Define _puertos_ (interfaces) que implementan otros paquetes: layout, geometría, almacenamiento. Corre igual en el navegador, en Node, en un Worker y en tests.
3. **El documento es la verdad; lo demás se deriva.** Render, índices espaciales y cachés se reconstruyen desde el modelo. Los resultados de auto-layout sí se escriben en el documento, para que el archivo se pueda leer sin un motor de layout.
4. **Local primero, red después.** La app funciona entera sin conexión; el servidor solo retransmite y guarda copias.
5. **Formato estable, implementación libre.** El formato `.ocanvas` se versiona y documenta por separado. Lo interno puede cambiar sin romper archivos.
6. **Medir antes de optimizar.** Los benchmarks existen desde el hito H1 y tienen presupuesto. Rust/WASM propio entra solo cuando un benchmark lo pide.
7. **Accesible e internacional desde el principio.** Ningún texto fijo en el código, y ningún control que solo funcione con mouse.

---

## 3. Vista general

### 3.1 Estructura del monorepo

```
oblicua/
├─ apps/
│  ├─ web/            Editor (React + Vite). Herramientas, paneles, atajos.
│  ├─ desktop/        Envoltorio Tauri 2 (spike en H10, release en Fase 4).
│  └─ sync-server/    Servidor del protocolo Loro (Fase 3).
├─ packages/
│  ├─ format/         @oblicua-canvas/format: esquema, tipos, migraciones y lectura/escritura .ocanvas. Es el SDK público.
│  ├─ core/           Modelo, comandos, transacciones, parches, historial, selección, consultas de escena.
│  ├─ sync/           Adaptador CRDT (Loro), persistencia local, proveedores (pestañas, WebSocket).
│  ├─ renderer/       Interfaz Renderer + backend CanvasKit (WebGPU en el futuro).
│  ├─ layout/         Interfaz LayoutEngine + backend Taffy; constraints.
│  ├─ vector/         Redes vectoriales, geometría Bézier, booleanas, hit-testing de curvas.
│  ├─ export/         PNG, SVG, PDF; representación intermedia de UI y generadores de código.
│  ├─ plugin-api/     Tipos públicos de la API + runtime del sandbox.
│  ├─ ui/             Sistema de diseño de Oblicua: tokens + componentes accesibles.
│  └─ i18n/           Catálogos de mensajes y utilidades (Lingui).
├─ fixtures/          Documentos de prueba (.ocanvas.json), incluidos los de 1k, 10k y 50k nodos.
├─ tools/             Scripts: verificación de licencias, benchmarks, generación de esquemas.
└─ docs/              Arquitectura, ADRs (decisiones) y especificación del formato.
```

Se agregan dos paquetes que no estaban en el encargo: **`format`**, para que terceros lean archivos `.ocanvas` sin cargar el editor (es el SDK prometido), y **`ui`** / **`i18n`**, para que la identidad visual y los textos no queden atados a `apps/web`.

### 3.2 Dependencias permitidas

```
format ◄── core ◄── sync
             ▲  ◄── layout
             │  ◄── vector ◄── renderer ◄── export
             │  ◄── plugin-api
ui, i18n  (sin dependencias de dominio)
apps/*  ──► todo lo anterior
```

`core` define los puertos `LayoutEngine`, `GeometryProvider` y `DocBackend`, y `apps/web` conecta las implementaciones. Las reglas se controlan en CI con un script propio (`pnpm check:boundaries`, ver ADR 0016): un import prohibido rompe el build.

### 3.3 Flujo de datos

```
  Puntero / teclado / plugin
            │ intención
            ▼
  Herramienta (apps/web) ──► Comando (core) ──► Transacción ──► Parches
                                                    │             │
                                    Historial ◄─────┘             ├──► sync (Loro) ──► IndexedDB · otras pestañas · servidor
                                                                  │          │
                                                                  ▼          ▼ parches remotos
                                                        Modelo en memoria (core)
                                                                  │ un evento de cambio por transacción
                                           ┌──────────────────────┼──────────────────────┐
                                           ▼                      ▼                      ▼
                                   Layout (Taffy)        Renderer (CanvasKit)      Paneles (React)
```

---

## 4. Decisiones

Cada decisión tiene contexto, opciones, recomendación y consecuencias. Cada una tiene su ADR en [`docs/adr/`](adr/README.md), para que el historial de decisiones quede en el repositorio.

### 4.1 Lenguaje, herramientas y monorepo

**Decisión:** TypeScript estricto en todos los paquetes. Rust solo para módulos WASM propios y solo cuando haga falta; la Fase 1 no lo necesita.

- **Node 26 LTS** (ya instalado) y **pnpm 12** con workspaces. Sin Turborepo al principio: `pnpm -r` y referencias de proyecto de TypeScript alcanzan. Turborepo (MIT) se suma si los builds se vuelven lentos.
- **TypeScript 7** (el compilador nativo, mucho más rápido) si en H0 todas las herramientas lo soportan; si no, la última 5.x hasta que lo hagan. `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
- **Biome 2** para lint y formato (una sola herramienta, rápida, MIT/Apache).
- **Vite 8** para la app y **Vitest 5** para tests y benchmarks; **Playwright 1.65** para pruebas de punta a punta en Chromium, Firefox y WebKit.

**Por qué no un núcleo en Rust** como Penpot o Graphite: con tres personas, la velocidad de iteración pesa más. Además, las partes que exigen rendimiento nativo (rasterizado, CRDT, layout) ya vienen en WASM de proyectos maduros. Lo que queda en TS (modelo, comandos, herramientas) no es el cuello de botella si se cuidan las asignaciones de memoria en los caminos críticos. Si un benchmark demuestra lo contrario, ese módulo concreto se porta a Rust.

**Costo de Rust cuando llegue:** en Windows hace falta `rustup` y las herramientas de compilación de C++ (gratuitas). Por eso la Fase 1 queda libre de Rust.

### 4.2 Modelo de documento (`core`)

**Nodos de la Fase 1:** `document`, `page`, `frame`, `group`, `rectangle`, `ellipse`, `polygon`, `star`, `line`, `vector`, `text`. En la Fase 2 se suman `component`, `instance` y `boolean`. Las imágenes son un tipo de _relleno_, no un nodo, para que cualquier forma pueda llevar una imagen.

**Propiedades comunes:** `id`, `name`, `visible`, `locked`, `opacity`, `blendMode`, `transform` (matriz afín 2×3 relativa al padre), `size`, `fills[]`, `strokes[]` (con grosor, alineación y guiones), `cornerRadius` (por esquina), `clipsContent` (frames), `exportSettings[]`, `pluginData` (espacio por plugin). Quedan reservados para fases siguientes: `effects`, `constraints`, `layout`, `layoutChild`, `componentProps`, `codeBindings` e `interactions`.

**Color:** valores flotantes de 0 a 1 por canal, con un espacio de color declarado a nivel documento (`srgb` o `display-p3`). El render de P3 llega después, pero el formato lo soporta desde la v1, así no hay que migrar.

**Identificadores:** cadenas aleatorias de 12 caracteres en base62 (unos 71 bits), generadas con `crypto.getRandomValues`. Son únicas sin coordinar, que es lo que hace falta para trabajar offline, y cortas para no inflar archivos.

**Almacenamiento en memoria:** `Map<NodeId, NodeRecord>` con `parentId` y una lista ordenada de hijos, más cachés derivados (transformación global y caja envolvente), cada uno con un contador de versión por nodo que invalida cachés del render.

**Parches**, el idioma común entre `core`, `sync` e historial:

```ts
type Patch =
  | { op: 'create'; node: NodeRecord; parent: NodeId; index: number }
  | { op: 'delete'; id: NodeId }
  | { op: 'set'; id: NodeId; key: PropKey; value: unknown } // valor atómico por propiedad
  | { op: 'move'; id: NodeId; parent: NodeId; index: number };
```

La granularidad es **por propiedad de primer nivel**, como en Figma: todo el arreglo `fills` es un valor. Esto mantiene la fusión simple y predecible. El contenido de texto también es un valor atómico en la Fase 1; en la Fase 3 puede pasar a texto CRDT carácter por carácter (Loro lo soporta) si la colaboración sobre un mismo texto lo pide.

**Comandos y transacciones:**

```ts
defineCommand({
  id: 'nodes.align',
  label: msg`Alinear`, // texto traducible para el historial y la paleta de comandos
  run(tx, { ids, edge }) {
    /* lee el modelo y llama a tx.set/move/create/delete */
  },
});
```

- Una transacción agrupa parches, valida invariantes (por ejemplo, que no haya ciclos en el árbol ni nodos huérfanos), emite **un** evento de cambio y produce **una** entrada de historial.
- **Gestos continuos** (arrastrar, cambiar tamaño): la transacción queda abierta mientras dura el gesto. El modelo se actualiza en cada cuadro, `sync` envía cambios intermedios a unos 30 Hz para que otros vean el movimiento en vivo, y al soltar se cierra como una sola entrada de historial.

**Historial (deshacer/rehacer):** cada entrada guarda los parches inversos y la selección de antes y de después. Es **local a cada usuario**: los cambios remotos no entran en tu historial. Para colaborar se agrega una regla: **deshacer no pisa trabajo ajeno**. Un `set` inverso se aplica solo si el valor actual sigue siendo el que vos pusiste; si otra persona lo cambió después, ese parche se omite. Los parches sobre nodos borrados por otro también se omiten. La regla se verifica con tests de propiedades.

**Selección:** estado efímero en `core`, fuera del documento. En la Fase 3 se comparte como presencia (ver 4.11).

### 4.3 CRDT para colaboración: Loro

El problema central de un editor de diseño no es el texto, es el **árbol de capas**. Dos personas pueden mover nodos a la vez y crear un ciclo (A dentro de B y B dentro de A) o duplicar un nodo. Un CRDT sin operación de movimiento obliga a resolverlo a mano.

| Criterio                         | **Loro** 1.20                                                                       | Yjs 13.6 (v14 en RC)                                            | Automerge 3.5  |
| -------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------- |
| Licencia                         | MIT                                                                                 | MIT                                                             | MIT            |
| Árbol con movimiento concurrente | **Nativo** (algoritmo de Kleppmann et al., con índices fraccionarios para el orden) | No. Hay que modelar padre + orden y reparar ciclos en la app    | No             |
| Mapas con último-escritor-gana   | Sí                                                                                  | Sí                                                              | Sí             |
| Texto colaborativo               | Sí (Fugue / Eg-walker)                                                              | Sí, el más probado                                              | Sí             |
| Historial y viaje en el tiempo   | Sí (checkout a cualquier versión, snapshots superficiales)                          | Limitado (más en v14)                                           | Sí             |
| Presencia y cursores             | `EphemeralStore` (desde 1.5)                                                        | Awareness                                                       | Repo / efímero |
| Sync de red                      | Loro Protocol (jun-2026) + `loro-websocket`; servidor Rust en 0.1                   | El ecosistema más grande (Hocuspocus, y-websocket, y-indexeddb) | automerge-repo |
| Implementación                   | Rust → WASM (varios MB)                                                             | JS puro y liviano                                               | Rust → WASM    |
| Madurez                          | 1.0 en oct-2024, publica seguido (1.20.0 salió hoy)                                 | Muy madura; v14 en transición                                   | Madura         |

**Recomendación: Loro.** Encaja con el dominio (árbol movible, mapas por propiedad, texto, versiones) y con la visión local-first: fusiones correctas después de semanas offline e historial de versiones gratis. Figma no usa un CRDT porque su servidor es autoritativo y siempre online; nosotros sí lo necesitamos, porque prometemos trabajo offline real.

**Cómo se integra:** `core` no importa Loro. `sync` implementa el puerto `DocBackend`:

- Jerarquía → `LoroTree` (un nodo del árbol por nodo de diseño; `move` nativo).
- Propiedades → el `LoroMap` de datos de cada nodo del árbol, con una clave por propiedad.
- Parches locales → operaciones Loro dentro de un `commit`. Eventos remotos de Loro → parches que `core` aplica sin tocar tu historial.

**Riesgos y mitigaciones:**

- _Ecosistema más chico que Yjs._ El protocolo y el servidor son nuevos. Mitigación: el servidor que necesitamos es chico (retransmitir y guardar); lo escribimos nosotros sobre el protocolo.
- _Errores de convergencia._ El changelog registra uno corregido en el árbol movible (1.13.9). Mitigación: tests de fuzzing propios en CI, con N pares, operaciones aleatorias concurrentes y la comprobación de que todos convergen al mismo estado; versiones fijadas.
- _Tamaño del WASM y costo de cruzar JS↔WASM._ Mitigación: Loro se descarga una vez y queda en caché (PWA); el modelo de lectura vive en JS y a Loro solo le llegan deltas.
- **Plan B:** un adaptador Yjs con padre + índice fraccionario + reparación de ciclos. El puerto `DocBackend` hace posible el cambio, aunque costaría.

### 4.4 Formato `.ocanvas`

**Contenedor:** ZIP (con `fflate`, MIT), como `.docx`, `.sketch` o `.penpot`:

```
mi-diseño.ocanvas
├─ mimetype              "application/vnd.oblicua.ocanvas+zip" (primera entrada, sin comprimir)
├─ manifest.json         formatVersion, generador, fechas, páginas, assets con hash
├─ document.json         árbol del documento (es lo que define el formato)
├─ assets/<sha256>.<ext> imágenes y fuentes embebidas (deduplicadas por hash)
├─ thumbnail.png
└─ state/document.loro   opcional: estado CRDT con historial, más el hash de document.json
```

- **`document.json` manda.** Si alguien edita el JSON a mano (es un formato abierto), el hash ya no coincide, se descarta el estado CRDT y se reconstruye desde el JSON. Se pierde el historial, nunca el contenido.
- **Variante plana `.ocanvas.json`:** el mismo esquema, con assets en línea. Sirve para fixtures, tests, diffs en git y archivos chicos.
- **Árbol anidado** (`children: [...]`) en el JSON porque es lo más legible para humanos y para el SDK. Internamente `core` usa un mapa plano.

**Esquema y versionado:**

- El esquema se escribe en **Zod 4** (MIT) como fuente única, y de ahí salen tipos TypeScript y un **JSON Schema publicado por versión** (`schemas/ocanvas-1.0.schema.json`), para que cualquier lenguaje pueda validar.
- `formatVersion` tiene la forma mayor.menor. Un cambio de menor solo agrega campos opcionales; uno de mayor rompe compatibilidad y trae una migración (cadena de funciones puras `vN → vN+1` en `@oblicua-canvas/format`).
- **Compatibilidad hacia adelante:** los campos desconocidos se conservan al leer y escribir. Una versión vieja de Oblicua Canvas no borra datos de una nueva.
- La especificación legible (`docs/formato/`) se genera desde el esquema y se completa a mano con ejemplos.

**SDK (`@oblicua-canvas/format`):** leer, validar, migrar, recorrer y escribir `.ocanvas` desde Node, Deno, Bun o el navegador, sin dependencias del editor. Esto entrega la promesa de formato abierto desde la Fase 1.

### 4.5 Render: CanvasKit hoy, WebGPU como investigación

| Opción                                 | A favor                                                                                                                                                                                                                                                         | En contra                                                                                                                           |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **CanvasKit** (Skia WASM, 0.42, BSD-3) | Motor de Chrome, Android y Flutter. Paths, gradientes, modos de fusión, filtros (blur y sombras), PathOps (booleanas), SkParagraph con HarfBuzz e ICU (texto), grabación de `Picture` para cachear. Corre en Node. Penpot (vía rust-skia) y OpenPencil lo usan. | WASM pesado (varios MB). El paquete npm no incluye build WebGPU: el backend Dawn se retiró y Graphite no se publica para CanvasKit. |
| Vello (Linebender, Apache/MIT)         | Render 2D por cómputo en GPU, muy rápido; `vello_gpu` (antes `vello_hybrid`) con backend WebGL2.                                                                                                                                                                | Requiere Rust. Su texto (parley) y sus filtros están menos maduros. WebGPU todavía es experimental fuera de Chrome.                 |
| WebGPU propio                          | Control total, como hizo Figma.                                                                                                                                                                                                                                 | Años de trabajo. Imposible para el equipo antes de 2028.                                                                            |

**Decisión:** CanvasKit sobre WebGL2, con superficie por CPU como respaldo. **WebGPU queda como investigación en 2027**: un spike que compare Vello con CanvasKit-Graphite (si sale) detrás de la misma interfaz. Hoy WebGPU funciona en Chrome, Edge, Safari 26 y Firefox 141 en Windows, pero **no está completo en Linux** ni en Firefox para Mac Intel. Un render de lanzamiento que depende de WebGPU dejaría usuarios afuera.

**Interfaz `Renderer`** (en `renderer`; implementada en H3, ver ADR 0020):

```ts
interface Renderer {
  attach(canvas: HTMLCanvasElement | OffscreenCanvas): void;
  resize(width: number, height: number, pixelRatio: number): void; // tamaño y densidad
  setPage(page: NodeId): void;
  setCamera(camera: Camera): void; // pan y zoom
  setOverlay(overlay: Overlay): void; // contorno de la selección
  update(changes: SceneChanges): void; // nodos cambiados desde el último cuadro
  frame(): FrameStats | undefined; // dibuja solo si hay algo sucio
  rasterize(req: RasterRequest): RasterImage; // snapshots, export PNG, miniaturas
  dispose(): void;
}
```

El backend recibe una **escena neutral**: geometría con paths en coordenadas propias y descriptores de pintura, sin tipos de Skia. Por dentro, el backend CanvasKit cachea `SkPath` y pinturas por nodo según su versión (desde H10, también `SkPicture` si las mediciones lo piden). Cambiar de backend implica reescribir la traducción, no el editor.

**Estrategia para 60 fps con más de 10.000 nodos** (se aplica por etapas según lo que digan los benchmarks):

1. **Descarte por viewport** con índice espacial (`rbush`, MIT) por página. También se usa para elegir candidatos en hit-testing.
2. **Bucle de cuadro solo si hay cambios** (`requestAnimationFrame` bajo demanda).
3. **Caché de `Picture` por nodo y por subárbol.** Un frame que no cambió se dibuja con una sola llamada.
4. **Nivel de detalle:** con zoom muy alejado se omiten nodos de menos de 0,5 px y el texto diminuto se reemplaza por bloques.
5. **Tiles rasterizados** por nivel de zoom, reutilizados y escalados durante pan y zoom y re-rasterizados al terminar el gesto. Es lo que hacen Figma y el nuevo motor de Penpot; se implementa en H10 si los pasos 1 a 4 no alcanzan.
6. **Render en Worker con `OffscreenCanvas`** como opción futura. La escena neutral es serializable a propósito.

### 4.6 Texto

Es el riesgo técnico más subestimado en editores sobre canvas.

- **Forma y layout:** SkParagraph de CanvasKit (HarfBuzz para shaping, ICU para cortes de línea y texto bidireccional). Cubre español y escrituras complejas sin trabajo propio.
- **Fuentes:** las incluidas en la interfaz (Manrope, Montserrat y JetBrains Mono, OFL); el catálogo de Google Fonts bajo demanda, por su API oficial y con caché para usar sin conexión; fuentes locales con Local Font Access (solo Chromium) o desde el sistema en la app de escritorio. CanvasKit decodifica WOFF2, también variables (verificado en H6). El documento referencia familia y estilo, y puede embeber la fuente en `.ocanvas` solo si su licencia lo permite. Detalle en el [ADR 0023](adr/0023-texto-render-y-fuentes.md).
- **Tamaño automático:** el renderer mide con caché y la sesión guarda el tamaño de los textos automáticos en el documento, en el mismo paso del historial (puerto `TextMeasurer` de `core`).
- **Edición en el lienzo:** un `<textarea>` oculto recibe teclado, IME y portapapeles en todos los navegadores; cada cambio se traduce en un comando. **EditContext** (Chromium) queda como mejora posible: el campo ya cubre los tres navegadores (H7, [ADR 0024](adr/0024-edicion-de-texto.md)). El cursor y la selección se dibujan con las consultas de posición de SkParagraph. Los estilos por tramo se guardan en `styleRuns`.
- **Al exportar:** en SVG, `<text>` con referencias de fuente o la opción de convertir a contornos; en PNG, el mismo motor que en pantalla.

### 4.7 Auto-layout: Taffy

| Criterio             | **Taffy** (Rust, MIT)                                          | Yoga 3.2 (C++, MIT)                                            |
| -------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- |
| Algoritmos           | Flexbox, **CSS Grid**, Block                                   | Solo Flexbox                                                   |
| Fidelidad con la web | Su suite de tests se genera comparando con Chrome              | Valores por defecto propios; desvíos conocidos respecto de CSS |
| Bindings JS          | `taffy-layout` 4.1 (comunitario, MIT, actualizado en dic-2026) | `yoga-layout` oficial (última publicación en dic-2024)         |
| Usuarios             | Bevy, Zed, Dioxus/Blitz                                        | React Native, Ink; Unity UI Toolkit usa Yoga                   |

**Recomendación: Taffy.** La promesa "diseño = código" exige que el auto-layout se comporte como el CSS que exportamos, y Grid es necesario para estar a la par de los editores actuales. Yoga queda como respaldo detrás de la interfaz `LayoutEngine`.

- **Modelo propio en el formato**, con semántica de diseñador: dirección, `gap`, `padding`, alineaciones, `wrap`, hijos `fixed`/`hug`/`fill`, hijos absolutos y mínimos y máximos. Un adaptador lo traduce a estilos de Taffy. El formato no depende de Taffy.
- **Incremental:** solo se recalculan subárboles de auto-layout sucios. La medición de texto pasa por un callback hacia SkParagraph, con caché.
- **Riesgo:** los bindings son comunitarios. Mitigación: son MIT y se pueden _forkear_, o generamos los nuestros con `wasm-bindgen` (ahí recién entra Rust).
- **Constraints** (fuera de auto-layout: izquierda, derecha, centro, escala) se resuelven en TS; son simples.

### 4.8 Vectores y redes vectoriales

**Decisión:** el formato v1 guarda los vectores como **red vectorial**: vértices, segmentos con tangentes Bézier y regiones con bucles y regla de relleno, en la misma línea que el modelo público de Figma. Un path SVG es una red donde cada vértice tiene grado 2 o menos, así que la Fase 1 trabaja con paths sin necesitar una migración cuando lleguen las redes completas.

- **Fase 1 (H8):** pluma para paths, edición de puntos y manijas (simétricas, en ángulo o libres), cerrar y abrir, convertir formas a vector, pegar paths SVG.
- **Fase 2:** ramificación (grado mayor a 2) y regiones de relleno que se activan con un clic. El algoritmo, documentado públicamente por quienes lo implementaron en Figma, inserta vértices en las intersecciones, recorre medias aristas para encontrar ciclos mínimos y deriva las caras del grafo plano.
- **Trazos:** se dibujan por segmento con uniones correctas en vértices de grado alto.
- **Booleanas:** con **Skia PathOps** (`Path.MakeFromOp` en CanvasKit), robusto y probado. Los nodos `boolean` son **no destructivos** (se recalculan) y "aplanar" los vuelve destructivos. El resultado se convierte de vuelta a red.
- `vector` recibe PathOps por inyección: no importa CanvasKit directamente, así sus tests pueden usar CanvasKit en Node.

### 4.9 Exportación y generación de código

- **PNG:** se rasteriza con el mismo renderer (en Node, en un Worker o en pantalla), con escalas 1×, 2×, 3× o personalizadas.
- **SVG:** un serializador propio desde el modelo, no desde el canvas. Así el SVG es semántico (grupos, ids, `<defs>` de gradientes) y legible.
- **PDF (Fase 2):** pdf-lib (MIT) con traducción propia de paths y pinturas y fuentes embebidas. Aviso: pdf-lib no recibe versiones desde hace años (1.17.1). En la Fase 2 se evalúa un fork mantenido o el backend PDF de Skia (que requiere compilar CanvasKit a medida).
- **Código (Fase 3):** diseño → **representación intermedia de UI** (árbol semántico con layout flex/grid/absoluto, estilos resueltos, referencias a variables y componentes con props) → generadores puros:

| Destino    | Salida                                                                                                                                                     | Correspondencia de layout           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| React      | TSX + CSS Modules (Tailwind opcional)                                                                                                                      | Flex/Grid directo                   |
| HTML + CSS | HTML semántico + CSS con variables                                                                                                                         | Flex/Grid directo                   |
| Flutter    | Widgets Dart                                                                                                                                               | `Row`/`Column`/`Wrap`/`Stack`       |
| Roblox     | Script Luau que construye `ScreenGui`/`Frame`/`TextLabel` con `UIListLayout` (con flex), `UIGridLayout`, `UIPadding`, `UICorner`, `UIStroke`, `UIGradient` | Parcial; se documentan las pérdidas |
| Unity      | **UI Toolkit** (UXML + USS)                                                                                                                                | Muy buena: USS usa flexbox vía Yoga |

Cada generador lleva tests de snapshot y, cuando hay compilador gratuito, una verificación de que la salida compila (`tsc` para React; `luau-analyze` del proyecto Luau, MIT, para Roblox).

**"Diseño = código":** en la Fase 3 los componentes pueden declarar `codeBindings` (paquete, export y mapeo de props). El exportador usa el componente real del repositorio del usuario en lugar de generar markup. Renderizar componentes de código vivos dentro del lienzo queda como investigación posterior.

### 4.10 Plugins

**API:** una fachada versionada (`oblicua.*`) sobre los comandos. Un plugin nunca toca el modelo directamente, así que todo lo que hace queda en el historial y se sincroniza. El manifiesto declara permisos (dominios de red, alcance de página o documento, acceso a la selección).

| Opción                                              | Aislamiento                                 | API            | Rendimiento                               | Referencia                                |
| --------------------------------------------------- | ------------------------------------------- | -------------- | ----------------------------------------- | ----------------------------------------- |
| **QuickJS → WASM** (`quickjs-emscripten` 0.32, MIT) | Fuerte (otra VM)                            | Síncrona       | Más lento que el JS nativo                | Figma, tras abandonar su sandbox anterior |
| SES / Hardened JS (`ses` 2.3, Apache-2.0)           | Medio (mismo motor, intrínsecos congelados) | Síncrona       | Nativo                                    | Penpot                                    |
| Worker + RPC                                        | Fuerte                                      | Solo asíncrona | Nativo, con muchos viajes de ida y vuelta | Figma en su primera versión               |

**Recomendación:** QuickJS-WASM en el hilo principal, con presupuesto de ejecución (manejador de interrupciones) y límites de memoria. La UI del plugin va en un iframe sandbox de origen nulo con CSP, comunicado por `postMessage`. Se confirma con un spike al iniciar la Fase 4. Lo que importa ahora es que **la API sea una capa sobre comandos**, y eso ya lo garantiza el principio 1.

### 4.11 Local-first, persistencia y sincronización

- **En el navegador:** el estado Loro (snapshot más actualizaciones incrementales) se guarda en IndexedDB en cada transacción (autoguardado). Hay una biblioteca local de archivos y recientes. Guardar y abrir `.ocanvas` usa la **File System Access API** en Chromium, que guarda el _handle_ para volver a guardar en el mismo archivo; en Firefox y Safari se descarga y se sube. La app es una **PWA** (`vite-plugin-pwa`, MIT) instalable que funciona offline, con los WASM en caché.
- **Entre pestañas (Fase 1):** un proveedor con `BroadcastChannel`. Es una primera demostración real de convergencia CRDT sin servidor.
- **Servidor (Fase 3):** Loro Protocol sobre WebSocket. En desarrollo, el `SimpleServer` de `loro-websocket`; en producción, un servidor propio chico (retransmitir, guardar snapshots y autorizar por sala). Dos destinos con costo cero:
  - **Cloudflare Workers + Durable Objects** (plan gratuito con Durable Objects respaldados por SQLite: 5 GB por cuenta y 1 GB por objeto). Un objeto por documento encaja naturalmente.
  - **Autohospedado** (Docker en cualquier VPS o PC) con SQLite, para quien quiera sus datos en su propia infraestructura.
    La lógica del servidor va en una librería con adaptadores, para no quedar atados a Cloudflare.
- **Presencia y cursores:** `EphemeralStore` de Loro (sin historial y con expiración).
- **Cifrado de punta a punta:** el protocolo de Loro contempla un modo cifrado donde el servidor nunca ve el contenido. Es un diferencial de privacidad a evaluar en la Fase 3.
- **Identidad y cuentas:** la decisión se pospone a la Fase 3. Al principio alcanzan enlaces de sala con token.

### 4.12 Escritorio: Tauri 2

Tauri 2 (2.13, MIT/Apache) usa el webview del sistema:

- **Windows:** WebView2 (Chromium). Buen soporte.
- **macOS:** WKWebView. WebGL2 sin problemas; WebGPU desde macOS 26.
- **Linux:** WebKitGTK. **Es el riesgo:** la propia documentación de Tauri recomienda un camino sin WebGL en Linux, y hay reportes de rendimiento irregular.

**Mitigación:** un spike en H10 que corre el editor con CanvasKit en las tres plataformas antes de invertir en escritorio. Si Linux no rinde, las opciones son una build de Linux con Electron (MIT) o el backend CEF de Tauri si ya está disponible. El escritorio aporta archivos reales, fuentes del sistema y la sensación de "mis archivos son míos".

### 4.13 Interfaz web

- **React 19 + Vite 8.** El estado del documento vive en `core` y la UI se suscribe con `useSyncExternalStore` y selectores finos. El estado solo de interfaz (herramienta activa, paneles) va en Zustand (MIT).
- **React Aria Components** (Adobe, Apache-2.0) como primitivas accesibles sin estilo, más un sistema de diseño propio en `packages/ui`: tokens con variables CSS, tema oscuro primero, tipografía OFL y una paleta e iconografía propias. No se copia la interfaz de Figma: la identidad se define en H0 con un documento corto de dirección visual.
- **Internacionalización con Lingui 6** (MIT) y mensajes ICU (plurales y género bien hechos). **Español como idioma fuente**, portugués de Brasil como segundo (alcance latinoamericano) e inglés como tercero. Números y unidades con `Intl`. El CI falla si hay textos sin extraer.
- **Accesibilidad:** el canvas es opaco para lectores de pantalla, así que todo lo que pasa en él tiene un espejo accesible. El panel de capas es un árbol ARIA, las propiedades son formularios, hay anuncios `aria-live` de selección y acciones, y todas las herramientas se usan con teclado. Más una paleta de comandos. Objetivo: WCAG 2.2 AA para la interfaz, con contraste en los tokens, `prefers-reduced-motion` y foco visible.

### 4.14 Importación (Fase 4)

- **Figma, solo con la API REST oficial** (`GET /v1/files/:key` más el endpoint de imágenes), con el token personal u OAuth del propio usuario. **No** se hace ingeniería inversa del `.fig`.
  - Leí los _Developer Terms_ de Figma (vigentes desde el 5 de mayo de 2026). No encontré una cláusula que prohíba explícitamente construir un producto competidor ni migrar archivos. Pero la licencia se limita a lo necesario para "desarrollar, probar y dar soporte a una integración", Figma puede cortar el acceso en cualquier momento y por cualquier motivo, y declara como propios los datos derivados de sus servicios. No revisé los términos de uso aceptable ni el acuerdo de servicio.
  - **Mitigación:** el importador corre del lado del cliente con el token del usuario (los datos nunca pasan por servidores nuestros), no guarda caché en ningún servidor, es un módulo opcional y aislado, y conviene una revisión legal antes de publicarlo.
- **Penpot:** se lee su formato de exportación (ZIP con JSON) a partir de su documentación. Su código es MPL-2.0, así que no lo copiamos.
- **SVG:** importación universal desde la Fase 1 (pegar SVG), ampliada en la Fase 4.

---

## 5. Rendimiento: presupuestos y medición

| Métrica                                                      | Presupuesto                                                                                                                | Desde                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Pan y zoom con 10.000 nodos visibles o parcialmente visibles | ≥ 60 fps (p95 ≤ 16,7 ms por cuadro)                                                                                        | H3 (línea base), H10 (cumplido: 59,8 fps, ADR 0027) |
| Aplicar una transacción de 1.000 parches                     | < 8 ms                                                                                                                     | H1                                                  |
| Abrir un documento de 10.000 nodos                           | < 2 s                                                                                                                      | H10 (1,6 s; importar, 1,9 s)                        |
| Sincronizar 1.000 operaciones remotas                        | < 50 ms                                                                                                                    | H2                                                  |
| Memoria con 10.000 nodos                                     | < 500 MB                                                                                                                   | H10 (161 MiB)                                       |
| Primera carga, con brotli                                    | ≤ 4 MiB en total: app ≤ 600 KiB y WASM ≤ 3,4 MiB (medido: CanvasKit 2,17 MiB, Loro 0,93 MiB, Taffy 0,16 MiB; ver ADR 0015) | H0                                                  |

- Los benchmarks viven en `tools/bench` (Vitest bench) con documentos sintéticos de 1k, 10k y 50k nodos en `fixtures/`.
- Los fps se miden con Playwright en recorridos de pan y zoom automatizados (`pnpm bench:fps`); la línea base está en `tools/bench/fps-base.json` (H3, ADR 0020).
- **Máquina de referencia:** una notebook del equipo con AMD Ryzen 7 5700G (gráficos integrados Radeon), 16 GB y Windows 11, definida en H3. Los runners de CI son ruidosos: ahí se sigue la tendencia y una regresión mayor al 10 % genera un aviso; los presupuestos estrictos se miden en la máquina de referencia.

---

## 6. Calidad

| Nivel         | Herramienta                                               | Qué cubre                                                                                 |
| ------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Unitarios     | Vitest                                                    | Todo paquete. `core` y `format` con cobertura ≥ 90 %.                                     |
| Propiedades   | fast-check (MIT)                                          | Convergencia CRDT con N pares; hacer y deshacer como identidad; ida y vuelta del formato. |
| Render        | CanvasKit en Node + pixelmatch (ISC)                      | Snapshots de imagen de fixtures, con tolerancia.                                          |
| Integración   | Vitest                                                    | `core` + `sync` + `layout` juntos, sin navegador.                                         |
| Punta a punta | Playwright (Chromium, Firefox, WebKit)                    | Flujos de usuario de cada hito.                                                           |
| Accesibilidad | axe vía Playwright + checklist de teclado manual por hito | Interfaz del editor.                                                                      |
| Benchmarks    | Vitest bench + Playwright                                 | Presupuestos de la sección 5.                                                             |

**CI:** GitHub Actions (gratis e ilimitado si el repositorio es público; 2.000 minutos por mes si es privado).

**Definición de terminado de cada hito:** tests en verde; `typecheck` estricto y lint sin errores; verificación de licencias en verde; sin regresiones de benchmark mayores al 10 %; textos nuevos extraídos a i18n; un resumen corto de qué funciona y qué sigue; **un commit por hito**.

---

## 7. Política de licencias

- **Permitidas en código que se distribuye:** MIT, Apache-2.0, BSD-2/3-Clause, ISC, 0BSD, Zlib, Unicode-3.0, BSL-1.0. Fuentes: **OFL-1.1** (permite incluirlas en el software; no es una licencia de librería, por eso la menciono aparte).
- **Prohibidas:** GPL, LGPL, AGPL, SSPL, BUSL, licencias "source-available" con restricciones (por ejemplo, la del SDK de tldraw) y MPL en código distribuido.
- **Excepción a confirmar:** herramientas solo de desarrollo que no se distribuyen. Por ejemplo, `axe-core` es MPL-2.0 y es la referencia para tests de accesibilidad. Propongo permitirla en `devDependencies` porque no viaja con el producto, pero lo dejo a su decisión.
- **Control automático:** `pnpm check:licenses` revisa todo el árbol de dependencias en CI. Las excepciones viven en `tools/license-exceptions.json` con su motivo y estado. Al cerrar H0 hay tres pendientes de aprobación, todas herramientas de build que no se distribuyen: `lightningcss` (MPL-2.0, el minificador de CSS de Vite 8) y `caniuse-lite` (CC-BY-4.0, datos que usa Babel).
- **Avisos de terceros:** se genera `THIRD_PARTY_NOTICES`. CanvasKit incluye FreeType, HarfBuzz, ICU, libpng y zlib, que exigen atribución.
- **Código de terceros:** se puede estudiar cualquier proyecto. Se puede copiar código MIT o Apache (OpenPencil, Graphite) con atribución. **No** se copia código MPL (Penpot) ni de licencias restrictivas.

---

## 8. Riesgos

| #   | Riesgo                                                                     | Prob. | Impacto | Mitigación                                                                                                 |
| --- | -------------------------------------------------------------------------- | ----- | ------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | **Alcance vs. equipo:** las cuatro fases superan 20 meses de tres personas | Alta  | Alto    | Alcance de lanzamiento definido (sección 9.4); hitos chicos con valor visible; recortar antes que atrasar. |
| 2   | **Edición de texto en canvas** (IME, bidi, emoji, accesibilidad)           | Alta  | Alto    | Dos hitos dedicados; textarea oculto más EditContext; tests con IME en Playwright.                         |
| 3   | Rendimiento con 10k nodos no alcanzado                                     | Media | Alto    | Benchmarks desde H1; tiles y LOD planificados; render en Worker como plan siguiente.                       |
| 4   | Madurez de Loro (errores, cambios de API)                                  | Media | Alto    | Fuzzing de convergencia; versiones fijadas; puerto `DocBackend` con plan B Yjs.                            |
| 5   | Peso de los WASM (CanvasKit + Loro + Taffy)                                | Media | Medio   | Presupuesto medido en H0; carga diferida; caché PWA; build de CanvasKit a medida si hace falta.            |
| 6   | Bindings comunitarios de Taffy abandonados                                 | Media | Medio   | Son MIT y se pueden _forkear_; bindings propios con wasm-bindgen; Yoga como respaldo.                      |
| 7   | Redes vectoriales completas (caras, booleanas)                             | Media | Medio   | El formato las soporta desde v1; la Fase 1 usa paths; PathOps para lo difícil.                             |
| 8   | WebGPU fragmentado (Linux)                                                 | Alta  | Bajo    | WebGL2 por defecto; WebGPU solo como investigación.                                                        |
| 9   | WebKitGTK en Linux para Tauri                                              | Media | Medio   | Spike en H10; Electron o CEF solo para Linux como salida.                                                  |
| 10  | Términos de la API de Figma                                                | Media | Medio   | Importador del lado del cliente, opcional y aislado; revisión legal antes de publicarlo.                   |
| 11  | Deshacer en colaboración con resultados sorpresivos                        | Media | Medio   | Regla "deshacer no pisa trabajo ajeno" con tests de propiedades.                                           |
| 12  | Seguridad de plugins                                                       | Baja  | Alto    | QuickJS aislado; permisos declarados; revisión de seguridad antes de abrir la API.                         |
| 13  | Diferencias entre navegadores (File System Access, Local Fonts)            | Alta  | Bajo    | Respaldo con descarga y subida; la app de escritorio cubre el resto.                                       |
| 14  | Dependencia de una sola persona en un área                                 | Media | Alto    | ADRs, revisión cruzada de PRs, documentación por paquete.                                                  |

---

## 9. Plan por hitos

Tamaño relativo: **S** (chico), **M** (mediano), **L** (grande). Cada hito cierra con la definición de terminado de la sección 6 y un commit.

### 9.1 Fase 1: base (objetivo: enero a junio de 2027)

| Hito                                  | Qué entrega                                                                                                                                                                                                                                                                                      | Criterio de aceptación                                                                                                                  | Tam. |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| **H0. Fundaciones**                   | Monorepo pnpm, TS estricto, Biome, Vitest, Playwright, CI, control de licencias y de dependencias entre paquetes, esqueletos de paquetes, ADRs. App web vacía con tema oscuro, i18n en español y primeras piezas de `ui`. Medición del peso de CanvasKit y Loro. Dirección visual en una página. | `pnpm test`, `typecheck` y `lint` en verde; prueba de humo E2E en los 3 navegadores; presupuesto de carga definido.                     | M    |
| **H1. Formato y modelo**              | `@oblicua-canvas/format` v1.0-alpha (esquema Zod → JSON Schema, tipos, ida y vuelta de `.ocanvas.json`). `core`: nodos de la Fase 1, ids, transacciones, parches, comandos, historial con agrupación, selección, transformaciones globales y cajas envolventes.                                  | Tests de propiedades (hacer y deshacer; ida y vuelta); benchmark de 10k nodos dentro del presupuesto.                                   | L    |
| **H2. Sync local (CRDT)**             | Adaptador Loro (`DocBackend`), mapeo de parches a Loro y de vuelta, autoguardado y restauración en IndexedDB, sincronización entre pestañas.                                                                                                                                                     | Fuzzing de convergencia (3 pares, movimientos concurrentes) en verde; recargar la página conserva el documento; dos pestañas convergen. | M    |
| **H3. Lienzo y render**               | Renderer CanvasKit: lienzo infinito (pan y zoom con mouse, trackpad y teclado; ajustar a selección), frames y formas con rellenos sólidos y gradientes, trazos, radios, opacidad, fusión y recorte; descarte con rbush; bucle por cambios; densidad de píxeles.                                  | Snapshots de render en Node; línea base de fps con 10k nodos registrada.                                                                | L    |
| **H4. Selección y transformación**    | Herramientas de selección (clic, Shift, rectángulo, selección profunda), mover, redimensionar (manijas, proporción, desde el centro), rotar, crear frames y formas, hit-testing, snapping y guías inteligentes, empujar con flechas, duplicar, borrar, copiar y pegar, sistema de atajos.        | E2E de cada herramienta; todo pasa por comandos y se puede deshacer.                                                                    | L    |
| **H5. Paneles, alineación y guías**   | Panel de capas (árbol accesible, reordenar arrastrando, renombrar, ocultar y bloquear), panel de propiedades (transformación, relleno, trazo, radios), selector de color (HEX y OKLCH con `culori`), alinear y distribuir, reglas y guías, páginas.                                              | E2E con teclado sin mouse; axe sin violaciones graves.                                                                                  | L    |
| **H6. Texto I: render y propiedades** | SkParagraph, carga de fuentes (incluidas, Google Fonts, locales), familia, peso, tamaño, interlineado, espaciado, alineación, ancho automático, alto automático o fijo.                                                                                                                          | Snapshots de texto (incluidos acentos, ñ y texto bidireccional); medición de texto cacheada.                                            | M    |
| **H7. Texto II: edición**             | Edición en el lienzo: cursor, selección, IME, portapapeles, estilos mixtos por rango; accesibilidad de la edición.                                                                                                                                                                               | E2E de escritura, IME y deshacer en los 3 navegadores.                                                                                  | L    |
| **H8. Vectores con pluma**            | Modelo de red vectorial (paths), pluma, edición de puntos y manijas, convertir formas a vector, pegar paths SVG.                                                                                                                                                                                 | Tests de geometría (bounds, hit-testing de curvas); E2E de la pluma.                                                                    | L    |
| **H9. Archivos y exportación**        | `.ocanvas` ZIP y `.ocanvas.json`; abrir, guardar y guardar como (File System Access con respaldo); recientes; migraciones; exportar PNG (escalas) y SVG (semántico); configuración de exportación por nodo.                                                                                      | Ida y vuelta de fixtures; SVG válido; PNG idéntico al render en pantalla dentro de la tolerancia.                                       | M    |
| **H10. Cierre de la Fase 1**          | Rendimiento (tiles y LOD si hacen falta) hasta cumplir 10k nodos a 60 fps; auditorías de accesibilidad e i18n (circuito pt-BR/en listo); **spike de Tauri** en Windows, macOS y Linux; especificación del formato v1.0 publicada; archivo de demostración. Tag `v0.1.0`.                         | Todos los presupuestos de la sección 5 en verde en la máquina de referencia; informe del spike de Tauri.                                | M    |

### 9.2 Fase 2: producto serio (objetivo: julio a diciembre de 2027)

| Hito | Contenido                                                                                                                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| H11  | Imágenes (rellenos de imagen, almacén de assets, modos de escala, recorte) y efectos (sombra exterior e interior, desenfoque de capa y de fondo). |
| H12  | Máscaras; booleanas vivas (PathOps); redes vectoriales completas (ramificación, regiones).                                                        |
| H13  | Componentes e instancias: overrides, intercambio, desacoplar, propagación de cambios en colaboración.                                             |
| H14  | Variantes y propiedades de componente (booleanas, texto, intercambio de instancia, variante).                                                     |
| H15  | Estilos y variables: colecciones, color, número, texto y booleano, alias, **modos claro y oscuro**, vinculación a propiedades.                    |
| H16  | Auto-layout I (Taffy: flex, hug/fill/fixed, padding, gap, wrap, hijos absolutos, mínimos y máximos) y constraints.                                |
| H17  | Auto-layout II (Grid) y exportación PDF.                                                                                                          |
| H18  | Cierre de la Fase 2: rendimiento con componentes, documentación del formato v1.x.                                                                 |

### 9.3 Fase 3: diferencial (objetivo: enero a junio de 2028)

| Hito | Contenido                                                                                                               |
| ---- | ----------------------------------------------------------------------------------------------------------------------- |
| H19  | Servidor de sync (Loro Protocol) con salas, permisos y compartir por enlace; despliegue en Durable Objects y en Docker. |
| H20  | Presencia: cursores, selección ajena y seguir a alguien.                                                                |
| H21  | Comentarios anclados a nodos o coordenadas, con hilos.                                                                  |
| H22  | Modo desarrollador: inspección, medidas, CSS y tokens, assets.                                                          |
| H23  | Representación intermedia de UI + exportación React y HTML+CSS; `codeBindings`.                                         |
| H24  | Exportadores Roblox (Luau) y Unity UI Toolkit; Flutter.                                                                 |
| H25  | Prototipado: interacciones, transiciones y reproductor de vista previa.                                                 |

### 9.4 Fase 4 y lanzamiento (objetivo: julio a octubre de 2028)

H26 runtime de plugins + API v1 y documentación · H27 importación de Figma (API) · H28 importación de Penpot · H29 bibliotecas compartidas · H30 app de escritorio (Tauri) · H31 formato compartido con la suite Oblicua Core.

**Mi recomendación de alcance para el lanzamiento 2028:** Fases 1 y 2 completas, más colaboración (H19 a H21), exportación React y HTML (H23) y Roblox (H24, un nicho con fuerte presencia latinoamericana y poca competencia), y plugins en beta. La importación de Figma y las bibliotecas compartidas pueden salir como beta o después del lanzamiento sin dañar la propuesta. **El calendario supone dedicación casi completa de las tres personas; si no es así, conviene recalibrarlo** (ver la sección 10).

---

## 10. Decisiones abiertas (las necesito de ustedes)

1. ~~**Licencia de Oblicua Canvas.**~~ Resuelta el 2026-12-09 en el [ADR 0047](adr/0047-licencia-uso-personal-gratis.md): código privado y uso personal gratis. Lo que sigue es la recomendación original. Recomiendo **MIT** para `@oblicua-canvas/format`, el SDK y los tipos de `plugin-api` (el formato tiene que poder adoptarlo cualquiera), y **MPL-2.0** para el editor y el servidor. Con MPL-2.0, quien modifique archivos de Oblicua Canvas y los distribuya tiene que publicar esos cambios, pero se puede combinar con software comercial. Es la elección de Penpot. Alternativas: Apache-2.0 en todo (máxima adopción, pero cualquiera puede cerrar un fork) o AGPL para el servidor (protege contra que un tercero lo ofrezca como servicio, aunque espanta a empresas). Para contribuciones externas: DCO (firma por commit), sin CLA. Hay que decidirlo antes de publicar el repositorio.
2. ~~**¿Repositorio público desde H0?**~~ Resuelta en el ADR 0047: privado. Recomiendo que sí: CI ilimitado y gratuito, transparencia y comunidad temprana. La alternativa es privado hasta la v0.1.0.
3. **Dedicación del equipo** (horas por semana de cada uno), para calibrar el calendario de la sección 9.
4. **Plataformas objetivo:** propongo las últimas dos versiones de Chrome, Edge, Firefox y Safari en escritorio, con WebGL2 como mínimo. Tablet y móvil solo como visor después de 2028.
5. **Idiomas:** español como fuente, después pt-BR e inglés. ¿Confirman el orden?
6. **Scope de npm** (`@oblicua` o `@oblicua`) y dominio: verificar disponibilidad y registrarlos temprano.
7. ~~**Excepción de licencias** para herramientas de desarrollo no distribuidas (por ejemplo, `axe-core`, MPL-2.0).~~ Resuelta en H5: `axe-core` aprobado solo como dependencia de desarrollo (ADR 0022).

---

## 11. Versiones verificadas (npm, 4 de diciembre de 2026)

| Paquete                           | Versión                                                                                                                               | Licencia         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| canvaskit-wasm                    | 0.42.0                                                                                                                                | BSD-3-Clause     |
| loro-crdt / loro-websocket        | 1.20.0 / 0.6.2 (en el repo, Loro está fijado en 1.19.1: la 1.20.0 salió el mismo día y pnpm frena versiones tan nuevas; ver ADR 0003) | MIT              |
| yjs (referencia)                  | 13.6.33 (v14 en RC)                                                                                                                   | MIT              |
| @automerge/automerge (referencia) | 3.5.0                                                                                                                                 | MIT              |
| taffy-layout / yoga-layout        | 4.1.1 / 3.2.1                                                                                                                         | MIT              |
| quickjs-emscripten / ses          | 0.32.0 / 2.3.0                                                                                                                        | MIT / Apache-2.0 |
| react / vite / vitest             | 19.3.1 / 8.4.1 / 5.1.2                                                                                                                | MIT              |
| @playwright/test                  | 1.65.2                                                                                                                                | Apache-2.0       |
| typescript                        | 7.0.2                                                                                                                                 | Apache-2.0       |
| @biomejs/biome                    | 2.6.10                                                                                                                                | MIT o Apache-2.0 |
| react-aria-components             | 1.23.0                                                                                                                                | Apache-2.0       |
| @lingui/core                      | 6.12.0                                                                                                                                | MIT              |
| zod / fflate / rbush / culori     | 4.6.7 / 0.8.3 / 4.0.1 / 4.0.2                                                                                                         | MIT              |
| pdf-lib                           | 1.17.1 (sin versiones nuevas desde hace años)                                                                                         | MIT              |
| @tauri-apps/cli                   | 2.13.0                                                                                                                                | Apache-2.0 o MIT |

## 12. Fuentes consultadas

- Loro: [blog y changelog](https://www.loro.dev/blog), [árboles movibles en Loro](https://loro.dev/blog/movable-tree), [EphemeralStore](https://www.loro.dev/docs/tutorial/ephemeral), [Loro Protocol](https://loro.dev/blog/loro-protocol), [repositorio del protocolo](https://github.com/loro-dev/protocol), [benchmarks](https://loro.dev/docs/performance), [changelog de loro-crdt](https://unpkg.com/loro-crdt@1.13.9/CHANGELOG.md)
- Yjs: [repositorio](https://github.com/yjs/yjs/), [discusión Yjs vs Loro](https://discuss.yjs.dev/t/yjs-vs-loro-new-crdt-lib/2567)
- CanvasKit: [changelog](https://skia.googlesource.com/skia/+/refs/heads/main/modules/canvaskit/CHANGELOG.md), [hilo sobre CanvasKit y WebGPU](https://groups.google.com/g/skia-discuss/c/V9ecYV47-t0)
- WebGPU: [soporte en navegadores principales (web.dev)](https://web.dev/blog/webgpu-supported-major-browsers), [Figma: render con WebGPU](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)
- Vello: [vello_gpu (antes vello_hybrid)](https://docs.rs/vello_gpu)
- Penpot: [render-wasm](https://ark.sudovanilla.org/Penpot/penpot/src/branch/develop/render-wasm), [charla sobre el nuevo motor](https://www.wearedevelopers.com/en/videos/1353/rendering-design-software-in-the-browser-at-penpot), [plugins de Penpot](https://help.penpot.app/plugins/getting-started/)
- OpenPencil: [reseña en openalternative](https://openalternative.co/openpencil)
- Layout: [Taffy](https://raw.githubusercontent.com/DioxusLabs/taffy/main/README.md), [taffy-layout (npm)](https://www.jsdelivr.com/package/npm/taffy-layout), [Yoga](https://npmjs.com/package/yoga-layout)
- Vectores: [Introducing Vector Networks (Figma)](https://www.figma.com/blog/introducing-vector-networks/), [The Engineering behind Figma's Vector Networks](https://alexharri.com/blog/vector-networks), [VectorNetwork en la API de plugins de Figma](https://developers.figma.com/docs/plugins/api/VectorNetwork), [Grida: red vectorial](https://grida.co/docs/vector-network)
- Plugins: [How we built the Figma plugin system](https://www.figma.com/blog/how-we-built-the-figma-plugin-system/), [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten)
- Texto: [EditContext en caniuse](https://caniuse.com/mdn-api_editcontext), [EditContext (Chrome)](https://developer.chrome.com/blog/introducing-editcontext-api)
- Escritorio: [Tauri: problemas gráficos en Linux](https://v2.tauri.app/develop/debug/linux-graphics/)
- Servidor: [límites de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits)
- Legal: [Figma Developer Terms](https://www.figma.com/legal/developer-terms/)
