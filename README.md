# Oblik

Editor de diseño de interfaces de **Oblicua Core**: local-first, con formato abierto, render nativo vía WebAssembly y colaboración en tiempo real basada en CRDT.

## Estado

| Hito   | Contenido                                                           | Estado                                                         |
| ------ | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| H0     | Fundaciones del monorepo, sistema de diseño, idiomas, CI            | ✓ `424fd64`                                                    |
| H1     | Formato `.oblik` (esquema, JSON Schema, SDK) y modelo del documento | ✓ `533055f`                                                    |
| H2     | Sincronización local con Loro, guardado en el dispositivo, pestañas | ✓ `14e3a8b`                                                    |
| **H3** | **Lienzo y render con CanvasKit**                                   | **Siguiente**                                                  |
| H4–H10 | Resto de la Fase 1                                                  | Ver el [plan por hitos](docs/arquitectura.md#9-plan-por-hitos) |

**Qué se puede hacer hoy en el editor:**

- El documento se abre solo: el último usado en este dispositivo, o uno nuevo.
- Con Marco (F), Rectángulo (R), Elipse (O) o Texto (T), un clic en el lienzo crea la forma. El lienzo todavía no dibuja (llega en H3), pero las formas aparecen en el panel de **Capas**, donde se pueden seleccionar.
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
| `pnpm bench`             | Benchmarks del modelo con 10.000 nodos                                                                                    |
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

## Estructura

```
apps/web             Editor (React + Vite)                     en uso desde H0
packages/format      Formato .oblik y SDK público               ✓ H1
packages/core        Modelo, comandos, historial, selección     ✓ H1
packages/sync        CRDT (Loro), guardado local, pestañas      ✓ H2
packages/renderer    Render con CanvasKit                       H3
packages/vector      Redes vectoriales y booleanas              H8
packages/export      PNG, SVG, PDF y generación de código       H9
packages/layout      Auto-layout con Taffy                      Fase 2
packages/plugin-api  API y sandbox de plugins                   Fase 4
packages/ui          Sistema de diseño de Oblicua
packages/i18n        Idiomas (español, portugués, inglés)
tools/               Controles de CI y mediciones
docs/                Arquitectura, ADRs, formato e identidad visual
```

## Próximo hito: H3, lienzo y render

Según el [plan](docs/arquitectura.md#9-plan-por-hitos) y el [ADR 0007](docs/adr/0007-canvaskit-webgl2.md):

- Renderer CanvasKit (Skia) sobre WebGL2, detrás de la interfaz `Renderer` en `packages/renderer`, que recibe una escena neutral sin tipos de Skia.
- Lienzo infinito: pan y zoom con mouse, trackpad y teclado; ajustar a la selección; densidad de píxeles.
- Dibujo de marcos y formas: rellenos sólidos y gradientes, trazos, radios, opacidad, modos de fusión y recorte.
- Descarte por viewport con índice espacial (`rbush`) y bucle de cuadro solo cuando hay cambios.
- Snapshots de render en Node y línea base de fps con 10.000 nodos.
- El WASM de CanvasKit se carga en segundo plano, igual que Loro ([ADR 0015](docs/adr/0015-presupuesto-de-carga.md)).

Puntos de partida en el código:

- `Session` y `DocumentStore` de `@oblik/core` ya dan la transformación global y la caja de cada nodo (`worldTransform`, `worldBounds`), con una versión por nodo para invalidar cachés.
- `onChange` avisa cada cambio con sus parches.
- `makeSyntheticFile(10_000)` de `@oblik/core/testing` genera documentos para benchmarks.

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
