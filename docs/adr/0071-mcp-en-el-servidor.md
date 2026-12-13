# ADR 0071: El MCP de Oblicua Canvas, en el servidor (M1: base y lectura)

- **Estado:** Aceptada
- **Fecha:** 2026-12-13

## Contexto

El paso siguiente de P2 es un servidor [MCP](https://modelcontextprotocol.io) para que Claude y otros agentes lean y diseñen en Oblicua Canvas, como el MCP de Figma ([plan](../informes/plan-mcp.md)). El equipo eligió el 2026-12-13 que corra **en el servidor publicado** (opción A), para que ande desde cualquier lado, también desde claude.ai, sin instalar nada.

## Decisión

- **Paquete `@oblicua-canvas/mcp`**: las herramientas y el protocolo, sin saber dónde corren. Recibe el permiso (`read` o `write`) y una función que da el snapshot de Loro de la sala; lo lee con `fileFromLoro`.
- **Protocolo propio y chico**: MCP sobre HTTP (Streamable HTTP) **sin estado** y con **respuestas JSON**: `initialize` (acuerda la versión: 2025-11-25, 2025-06-18, 2025-03-26 o 2024-11-05), `ping`, `tools/list` y `tools/call`; las notificaciones se contestan con 202, y `GET` y `DELETE` con 405 (no hay flujo SSE ni sesión). Los argumentos se validan con zod y su esquema JSON sale de zod (`z.toJSONSchema`). No se usa el SDK oficial: arrastra el servidor HTTP de Node y no hace falta para esto, así que el Worker no suma dependencias.
- **Ruta `/mcp`** en el servidor de sync (Node y Cloudflare). El permiso es el **token de un enlace de "Compartir"**, en `Authorization: Bearer <token>` o en la ruta (`/mcp/<token>`) para los clientes que no dejan poner cabeceras, como los conectores de claude.ai. En Cloudflare, el Worker verifica el token y pasa el pedido al Durable Object de la sala, con la sala y el permiso. El hub suma `documentSnapshot(roomId)`: carga la sala si hace falta y la trata como cualquier sala ociosa al terminar. CORS abierto (`*`): no hay cookies, el permiso viaja en el token.
- **Herramientas de lectura (M1)**: `get_document` (páginas y resumen), `get_tree` (una línea por capa, con profundidad y tope de líneas), `get_nodes` (JSON del formato, con los hijos resumidos y los datos grandes abreviados), `find_nodes` (por tipo, nombre o texto, sin distinguir tildes), `get_components`, `get_variables` y `get_styles`. Con un token de solo ver, las herramientas que editan no aparecen en la lista y se rechazan si se piden.
- **Editor**: en **Compartir**, **"Conectar un agente (MCP)"** arma la dirección (`…/mcp/<token>`) con el permiso y el vencimiento elegidos (quien solo ve comparte su propio permiso), la copia y muestra el comando de Claude Code (`claude mcp add --transport http oblicua-canvas <dirección>`).
- **Límites entre paquetes**: el servidor de sync deja de ser independiente y usa `@oblicua-canvas/mcp` (y, en sus pruebas, el formato y la sincronización). `mcp` puede usar el formato y la sincronización y no usa DOM.
- **Node sin compilar**: los paquetes importan sin extensión (como con un empaquetador). `src/resolve-ts.ts` es un gancho de resolución (`module.registerHooks`) que prueba `.ts` y `/index.ts`; el servidor arranca con `node --import ./src/resolve-ts.ts src/node.ts` (scripts, Playwright y Docker). La imagen de Docker copia los paquetes que usa el MCP.

## Consecuencias

- El Worker pesa 2,5 MB comprimido con el MCP (`wrangler deploy --dry-run`).
- Cada pedido lee el documento entero de la sala: alcanza para leer; para editar (M2) se reutiliza el mismo documento de Loro de la sala.
- Sin el motor del lienzo en el servidor no hay capturas ni medición exacta de textos (M2 y M4).
- La dirección MCP es secreta como el enlace de compartir: quien la tiene tiene ese permiso hasta que vence.
- La imagen de Docker no se probó en esta máquina (Docker no estaba corriendo).
