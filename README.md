# Oblik

Editor de diseño de interfaces de **Oblicua Core**: local-first, con formato abierto, render nativo vía WebAssembly y colaboración en tiempo real basada en CRDT.

## Estado

| Hito   | Contenido                                                           | Estado                                                         |
| ------ | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| H0     | Fundaciones del monorepo, sistema de diseño, idiomas, CI            | ✓ `424fd64`                                                    |
| H1     | Formato `.oblik` (esquema, JSON Schema, SDK) y modelo del documento | ✓ `533055f`                                                    |
| H2     | Sincronización local con Loro, guardado en el dispositivo, pestañas | ✓ `14e3a8b`                                                    |
| H3     | Lienzo y render con CanvasKit                                       | ✓                                                              |
| **H4** | **Selección y transformación**                                      | **Siguiente**                                                  |
| H5–H10 | Resto de la Fase 1                                                  | Ver el [plan por hitos](docs/arquitectura.md#9-plan-por-hitos) |

**Qué se puede hacer hoy en el editor:**

- El documento se abre solo: el último usado en este dispositivo, o uno nuevo.
- El lienzo dibuja el documento con CanvasKit sobre WebGL2 (o por CPU si no hay WebGL): marcos, rectángulos, elipses, polígonos, estrellas, líneas y vectores, con rellenos sólidos y gradientes, trazos, radios, opacidad, modos de fusión y recorte. Los textos se ven como bloques hasta H6.
- Con Marco (F), Rectángulo (R), Elipse (O) o Texto (T), un clic en el lienzo crea la forma ahí. Las capas se seleccionan en el panel de **Capas** y la selección se marca en el lienzo.
- Navegación: la rueda o el trackpad desplazan; Ctrl/⌘ + rueda o pellizcar hacen zoom; espacio + arrastrar, el botón del medio o la Mano (H) también desplazan. Ctrl + y Ctrl − acercan y alejan, Mayús+0 vuelve al 100 %, Mayús+1 muestra todo y Mayús+2 la selección. Con el lienzo enfocado y sin selección, las flechas desplazan.
- Ctrl+Z deshace, Ctrl+Mayús+Z o Ctrl+Y rehace, Supr elimina y Esc quita la selección.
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
packages/vector      Geometría de formas y redes vectoriales    H3 (edición en H8)
packages/export      PNG, SVG, PDF y generación de código       H9
packages/layout      Auto-layout con Taffy                      Fase 2
packages/plugin-api  API y sandbox de plugins                   Fase 4
packages/ui          Sistema de diseño de Oblicua
packages/i18n        Idiomas (español, portugués, inglés)
tools/               Controles de CI y mediciones
docs/                Arquitectura, ADRs, formato e identidad visual
```

## Próximo hito: H4, selección y transformación

Según el [plan](docs/arquitectura.md#9-plan-por-hitos):

- Herramientas de selección: clic, Mayús, rectángulo y selección profunda.
- Mover, redimensionar (manijas, mantener proporción, desde el centro) y rotar.
- Crear marcos y formas arrastrando.
- Hit-testing preciso, snapping y guías inteligentes.
- Empujar con las flechas, duplicar, borrar, copiar y pegar.
- Sistema de atajos.

Puntos de partida en el código:

- `Scene.query(página, rect)` de `@oblik/renderer` ya da los candidatos de cada punto o rectángulo, desde el índice `rbush`. El hit-testing fino sobre la geometría va encima de eso.
- `CanvasController.toPage()` (`apps/web/src/canvas`) convierte posiciones del puntero a coordenadas de la página. `Renderer.setOverlay` dibuja encima del documento: ahí van las manijas y las guías.
- Los gestos (`Session.beginGesture`) ya tienen deshacer como un solo paso, y la escena se actualiza en cada paso del gesto.
- Las flechas desplazan la vista cuando no hay selección. Con selección, quedan libres para empujar.

## Forma de trabajo

- Un hito a la vez, con tests en verde, un resumen corto y **un commit por hito**.
- Cada decisión importante se registra como ADR en `docs/adr/`.
- Los textos se escriben en español (fuente) y se traducen con `pnpm i18n:extract`.

## Decisiones pendientes

Ver la sección 10 de la [arquitectura](docs/arquitectura.md):

- Licencia de Oblik.
- Si el repositorio es público.
- Cuántas horas por semana tiene cada integrante, para calibrar el calendario.
- Aprobar las tres excepciones de licencia de herramientas de build (`tools/license-exceptions.json`).
- Logo de Oblicua Core en SVG (hoy es un recorte raster).

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Especificación del formato `.oblik`](docs/formato/README.md)
- [Decisiones (ADR)](docs/adr/README.md)
- [Dirección visual](docs/identidad-visual.md)

## Licencia

Pendiente de definir (ver la sección 10 de la arquitectura). Hasta entonces, el código no tiene licencia de uso pública.
