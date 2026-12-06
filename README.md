# Oblik

Editor de diseño de interfaces de **Oblicua Core**: local-first, con formato abierto, render nativo vía WebAssembly y colaboración en tiempo real basada en CRDT.

> **Estado:** hitos H0 (fundaciones), H1 (formato `.oblik` y modelo) y H2 (sincronización local con Loro) terminados. Los documentos se guardan en el dispositivo y se sincronizan entre pestañas. El editor todavía no dibuja: el lienzo llega en H3; mientras tanto, las formas creadas con un clic aparecen en Capas. Ver el [plan por hitos](docs/arquitectura.md#9-plan-por-hitos).

## Requisitos

- Node.js 26 o posterior
- pnpm 12 (`corepack enable` lo activa con la versión del proyecto)

## Comandos

| Comando                  | Qué hace                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`           | Instala las dependencias                                                                                                  |
| `pnpm dev`               | Levanta el editor en <http://localhost:5173>                                                                              |
| `pnpm build`             | Compila el editor para producción                                                                                         |
| `pnpm test`              | Tests unitarios (Vitest) de todos los paquetes                                                                            |
| `pnpm test:e2e`          | Tests de punta a punta en Chromium, Firefox y WebKit (la primera vez: `pnpm --filter @oblik/web exec playwright install`) |
| `pnpm lint` / `pnpm fix` | Lint y formato con Biome                                                                                                  |
| `pnpm typecheck`         | Tipos estrictos en todos los paquetes                                                                                     |
| `pnpm check`             | Lint, tipos, tests, límites y licencias juntos                                                                            |
| `pnpm check:boundaries`  | Verifica que cada paquete dependa solo de lo permitido                                                                    |
| `pnpm check:licenses`    | Verifica la política de licencias de las dependencias                                                                     |
| `pnpm check:i18n`        | Verifica que los catálogos de idiomas estén al día                                                                        |
| `pnpm check:size`        | Controla el peso del build contra el presupuesto de carga                                                                 |
| `pnpm i18n:extract`      | Extrae los textos nuevos a los catálogos                                                                                  |
| `pnpm measure:wasm`      | Mide el peso de los módulos WASM                                                                                          |
| `pnpm bench`             | Benchmarks del modelo con 10.000 nodos                                                                                    |

## Estructura

```
apps/web          Editor (React + Vite)
packages/format   Formato .oblik y SDK público          ✓ H1
packages/core     Modelo, comandos, historial            ✓ H1
packages/sync     CRDT (Loro) y persistencia local       ✓ H2
packages/renderer Render con CanvasKit                   (H3)
packages/vector   Redes vectoriales y booleanas          (H8)
packages/export   PNG, SVG, PDF y generación de código   (H9)
packages/layout   Auto-layout con Taffy                  (Fase 2)
packages/plugin-api  API y sandbox de plugins            (Fase 4)
packages/ui       Sistema de diseño de Oblicua
packages/i18n     Idiomas (español, portugués, inglés)
tools/            Controles de CI y mediciones
docs/             Arquitectura, ADRs e identidad visual
```

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Especificación del formato `.oblik`](docs/formato/README.md)
- [Decisiones (ADR)](docs/adr/README.md)
- [Dirección visual](docs/identidad-visual.md)

## Licencia

Pendiente de definir (ver la sección 10 de la arquitectura). Hasta entonces, el código no tiene licencia de uso pública.
