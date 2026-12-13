# Plan: el MCP de Oblicua Canvas

- **Fecha:** 2026-12-13
- **Estado:** propuesta, espera la aprobación del equipo (decide dónde corre).

## Qué es

Un servidor [MCP](https://modelcontextprotocol.io) para que Claude (y otros agentes) **lean y diseñen en Oblicua Canvas**, como el MCP de Figma, pero sin depender de tener la ventana abierta ([informe de Figma](investigacion-figma.md) §4.1). El agente ve el árbol de capas, saca capturas, crea pantallas y notas, exporta a código y responde comentarios. Todo pasa por los **comandos del núcleo**: cada pedido es un paso del historial (se deshace con Ctrl/⌘+Z) y, en un documento compartido, se ve en vivo en el editor de los demás.

No cambia el formato.

## Decisión 1: dónde corre

| Opción                                                                                 | A favor                                                                                                                                                                                                                                                                                                                             | En contra                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. En el servidor publicado (Cloudflare), por HTTP**                                 | Anda desde cualquier lado, también desde claude.ai, sin instalar nada.                                                                                                                                                                                                                                                              | Un Worker no tiene el motor del lienzo (CanvasKit, 3,3 MB): no puede **medir textos** (los textos automáticos quedan con un tamaño aproximado hasta que alguien abre el archivo) ni **sacar capturas**. Suma superficie de ataque al servidor público. |
| **B. Local, en la computadora de quien lo usa, como un colaborador más (recomendada)** | Corre en Node con **el mismo motor** que el editor: mide textos, saca capturas PNG idénticas, exporta a SVG, PDF y código. Se conecta a la sala como cualquier persona (con el enlace): aparece con su cursor y su nombre, y los cambios se ven en vivo. Abre también archivos `.ocanvas` del disco. No toca el servidor publicado. | Hay que tener Node y el repositorio (hoy, el equipo los tiene). No anda desde claude.ai en el navegador.                                                                                                                                               |
| C. A través de la ventana del editor (como el MCP de escritorio de Figma)              | Ve exactamente lo que ve la persona.                                                                                                                                                                                                                                                                                                | Necesita la ventana abierta y enfocada; es justo lo que el informe propone evitar.                                                                                                                                                                     |

**Recomiendo B para la primera versión**, con las herramientas en un paquete propio (`@oblicua-canvas/mcp`) que no sabe dónde corre. Así, más adelante, la opción A se suma con las herramientas que no necesitan el motor (leer, editar, comentar), sin rehacer nada.

## Decisión 2: qué documentos abre

- **Salas compartidas**, con el enlace de "Compartir": el permiso del enlace manda (**Puede ver**: solo leer; **Puede editar**: leer y editar).
- **Archivos `.ocanvas`** del disco: se leen, se editan y se guardan (con confirmación al pisar uno).
- Los documentos que solo están en el navegador (IndexedDB) **no**: para que el agente los vea, se comparten. Los documentos en la nube de la cuenta (H38) quedan para después.

## Las herramientas

Nombres en inglés, como las de Figma y el resto del ecosistema MCP; descripciones en castellano.

| Grupo         | Herramientas                                                                                                                                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Abrir**     | `open_room` (enlace), `open_file` (`.ocanvas`), `new_document`, `save_file`, `list_pages`, `set_page`                                                                                                                                                                               |
| **Leer**      | `get_tree` (árbol de capas, resumido y con profundidad), `get_node` (propiedades), `find_nodes` (por tipo o nombre), `get_selection` (lo que eligió quien comparte), `get_screenshot` (PNG de un marco, una selección o la página), `get_components`, `get_variables`, `get_styles` |
| **Editar**    | `create_nodes` (varios en un paso, con hijos), `update_nodes`, `move_nodes`, `delete_nodes`, `group_nodes`, `set_text`, `set_auto_layout`, `apply_style`, `bind_variable`, `create_component`, `create_instance`, `undo`                                                            |
| **Pizarra**   | `create_sticky`, `create_shape_with_text`, `connect` (conector entre dos piezas)                                                                                                                                                                                                    |
| **Código**    | `export_code` (React, HTML + CSS, Flutter, Roblox, Unity), `get_css` (CSS y tokens de una capa), `export_image` (PNG, SVG, PDF), `import_html` (de HTML a capas, el importador de páginas web)                                                                                      |
| **Crear**     | `create_screen` (marco con tamaño de dispositivo), `generate_image` (OBLICUA AI, con confirmación del costo)                                                                                                                                                                        |
| **Colaborar** | `get_comments`, `reply_comment`, `get_prototype` (flujos del prototipo)                                                                                                                                                                                                             |

Más una **habilidad para Claude Code** ("diseñar en Oblicua Canvas"): cómo abrir una sala, leer antes de editar, usar auto-layout y variables, y sacar una captura para revisar lo hecho.

## Seguridad

- El enlace de la sala es el permiso: el MCP no tiene acceso a nada que no se le dé. No guarda enlaces ni tokens en disco.
- Cada pedido de edición queda en el historial con el nombre del agente; en una sala se ve quién lo hizo.
- Las imágenes de OBLICUA AI cuestan créditos: `generate_image` pide confirmación arriba de un tope, como el MCP de OBLICUA.
- Dependencia nueva: el SDK oficial de MCP (`@modelcontextprotocol/sdk`, licencia MIT).

## Hitos

Uno por vez, cada uno con pruebas, ADR y su commit.

| Hito                                 | Contenido                                                                                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1. Base y lectura**               | Paquete `@oblicua-canvas/mcp` (stdio), abrir `.ocanvas` y salas, `get_tree`, `get_node`, `find_nodes`, `list_pages`. Presencia: el agente aparece en la sala.   |
| **M2. Capturas y código**            | Motor del lienzo en Node: medir textos, `get_screenshot`, `export_image`, `export_code`, `get_css`.                                                             |
| **M3. Editar**                       | Crear, cambiar, mover, agrupar y borrar; textos; auto-layout; estilos y variables; componentes e instancias; `undo`. Cada pedido, un paso del historial.        |
| **M4. Pizarra, comentarios y crear** | Notas, formas con texto y conectores; comentarios; prototipo; `create_screen`, `import_html`, `generate_image`.                                                 |
| **M5. Habilidad y documentación**    | Habilidad para Claude Code, guía de instalación (`claude mcp add`), ejemplos y una prueba de punta a punta que diseña una pantalla y la revisa con una captura. |

## Riesgos

- **Tamaño de las respuestas:** un árbol de capas grande no entra en el contexto del agente. `get_tree` resume (profundidad, solo nombres y tipos) y `get_node` da el detalle.
- **Fuentes en Node:** el motor necesita las fuentes del archivo; se bajan de Google Fonts como en el editor (y se guardan en una caché local).
- **Conflictos en vivo:** si la persona y el agente editan lo mismo a la vez, se resuelve como siempre (Loro), sin trabajo extra.

## Cómo seguimos

Con la decisión 1 aprobada (o cambiada), empiezo por **M1**.
