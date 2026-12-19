# Plan: el MCP de Oblicua Canvas

- **Fecha:** 2026-12-13
- **Estado:** aprobado el 2026-12-13, **en el servidor (opción A)**.

## Qué es

Un servidor [MCP](https://modelcontextprotocol.io) para que Claude (y otros agentes) **lean y diseñen en Oblicua Canvas**, como el MCP de Figma, pero sin depender de tener la ventana abierta ([informe de Figma](investigacion-figma.md) §4.1). El agente ve el árbol de capas, crea pantallas y notas, exporta a código y responde comentarios. Los cambios pasan por los **comandos del núcleo** y se ven en vivo en el editor de quienes tienen el archivo abierto.

No cambia el formato.

## Decisión: corre en el servidor publicado

Se eligió la **opción A**: el MCP vive en el servidor de sync de Cloudflare (y en el de Node/Docker), en la ruta `/mcp`. Anda desde cualquier lado, también desde claude.ai, sin instalar nada.

Lo que se pierde frente a correrlo en la computadora (opción B):

- **Medir textos:** el servidor no tiene el motor del lienzo (CanvasKit). Los textos que crea o cambia el agente toman un tamaño aproximado; el editor los vuelve a medir cuando alguien abre el archivo.
- **Capturas:** no hay `get_screenshot` en la primera versión. Queda evaluar el navegador de Cloudflare (Browser Run, que ya usamos para importar páginas web) abriendo el editor en modo lectura (M4).

Las herramientas viven en un paquete propio (`@oblicua-canvas/mcp`) que no sabe dónde corre: si algún día hace falta la opción B, se reutiliza.

## Cómo se conecta

- Solo **salas compartidas**: el permiso es el **token del enlace de "Compartir"** (**Puede ver**: solo leer; **Puede editar**: leer y editar). No hay archivos del disco ni documentos que solo están en el navegador.
- Dirección: `https://oblicua-canvas-sync.oblicua-canvas-sync-server.workers.dev/mcp`, con el token en `Authorization: Bearer <token>`. Para clientes que no dejan poner cabeceras (los conectores de claude.ai), también `…/mcp/<token>`: esa dirección es secreta como el enlace de compartir.
- En el editor, el diálogo de **Compartir** suma **"Conectar un agente (MCP)"**: copia la dirección y el comando para Claude Code (`claude mcp add --transport http …`).

## Protocolo

Implementación propia y chica de MCP sobre HTTP (Streamable HTTP, sin estado, respuestas JSON): `initialize`, `ping`, `tools/list` y `tools/call`. No se usa el SDK oficial: arrastra el servidor HTTP de Node y no hace falta para esto; así no suma dependencias y corre igual en Workers y en Node. Los argumentos se validan con zod (ya está en el formato).

## Las herramientas

Nombres en inglés, como las de Figma y el resto del ecosistema MCP; descripciones en castellano.

| Grupo         | Herramientas                                                                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Leer**      | `get_document` (páginas y resumen), `get_tree` (árbol de capas, con profundidad), `get_nodes` (propiedades), `find_nodes` (por tipo, nombre o texto), `get_components`, `get_variables`, `get_styles` |
| **Editar**    | `create_nodes` (varios en un paso, con hijos), `update_nodes`, `move_nodes`, `delete_nodes`, `group_nodes`, `set_text`, `set_auto_layout`, `apply_style`, `bind_variable`, `create_instance`          |
| **Pizarra**   | `create_sticky`, `create_shape_with_text`, `connect` (conector entre dos piezas)                                                                                                                      |
| **Código**    | `export_code` (React, HTML + CSS, Flutter, Roblox, Unity), `get_css` (CSS y tokens de una capa); `export_svg` en M4                                                                                   |
| **Colaborar** | `get_comments`, `add_comment`, `reply_comment`, `resolve_comment`, `get_prototype` (flujos del prototipo)                                                                                             |

Más una **habilidad para Claude Code** ("diseñar en Oblicua Canvas"): leer antes de editar, usar auto-layout y variables, y revisar lo hecho.

## Seguridad

- El token es el permiso: el MCP no ve nada que no se le dé. No guarda tokens.
- Con un token de solo lectura, las herramientas de edición no aparecen y, si se piden igual, se rechazan.
- Cada cambio del agente llega a la sala como el de cualquier colaborador, con su nombre en la presencia (M2).
- El servidor de sync deja de ser independiente: pasa a usar el formato y la sincronización (por el paquete `mcp`). Queda en las reglas de límites entre paquetes.

## Hitos

Uno por vez, cada uno con pruebas, ADR y su commit.

| Hito                                  | Contenido                                                                                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1. Base y lectura**                | Paquete `@oblicua-canvas/mcp`, protocolo, ruta `/mcp` en Cloudflare y Node con el token, herramientas de lectura, "Conectar un agente" en Compartir.                               |
| **M2. Editar**                        | Crear, cambiar, mover, agrupar y borrar; textos (medida aproximada); auto-layout; estilos y variables; instancias. Cada pedido, un cambio que se ve en vivo. Presencia del agente. |
| **M3. Pizarra, comentarios y código** | Notas, formas con texto y conectores; comentarios; prototipo; `export_code`, `get_css`. Hecho (ADR 0073).                                                                          |
| **M4. Capturas**                      | Evaluar y, si anda, `get_screenshot` y `export_svg` con el navegador de Cloudflare (necesitan el motor del lienzo). Hecho `get_screenshot` (ADR 0085).                             |
| **M5. Habilidad y documentación**     | Habilidad para Claude Code, guía de conexión (Claude Code y claude.ai) y una prueba de punta a punta que diseña una pantalla.                                                      |

## Riesgos

- **Tamaño de las respuestas:** un árbol grande no entra en el contexto del agente. `get_tree` resume (profundidad, nombres, tipos y medidas) y `get_nodes` da el detalle.
- **Tamaño del Worker:** el formato y la sincronización suman código al Worker; se mide al publicar.
- **Conflictos en vivo:** si la persona y el agente editan lo mismo a la vez, se resuelve como siempre (Loro), sin trabajo extra.
