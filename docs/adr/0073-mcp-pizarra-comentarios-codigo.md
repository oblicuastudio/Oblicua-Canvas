# ADR 0073: El MCP en la Pizarra, los comentarios y el código (M3)

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

Con M1 (ADR 0071) y M2 (ADR 0072) el agente lee y edita las capas de un archivo compartido. M3 suma lo que falta para trabajar como una persona más: la Pizarra, los comentarios, el prototipo y el paso a código ([plan](../informes/plan-mcp.md)).

## Decisión

- **Pizarra:** `create_stickies` (notas firmadas por "Agente IA", con color), `create_shapes_with_text` (las ocho formas, con texto y relleno) y `connect` (conectores pegados a dos capas de la misma página, con tipo de línea, puntas y un texto en el medio). Usan los comandos del núcleo de la Pizarra (`createSticky`, `createShapeWithText`, `createConnector`, `addConnectorLabel`), así que se ven y se comportan igual que los hechos a mano.
- **Comentarios:** `get_comments` (solo lectura), `add_comment` (sobre una capa o en un punto de una página), `reply_comment` y `resolve_comment`, firmados por "Agente IA". Van por `CommentStore` sobre una copia del documento de la sala y se mandan como cualquier cambio (`comments` en el contexto de las herramientas). Como en el editor, comentar pide un enlace de "Puede editar".
- **Prototipo:** `get_prototype` lista el marco de inicio de cada página y cada interacción (capa, gesto, destino y transición). Las interacciones se cambian con `update_nodes` (`props.interactions`).
- **Código:** `export_code` (React, HTML + CSS, Flutter, Roblox y Unity) y `get_css` (CSS con tokens), con los mismos generadores que el modo Desarrollo (`@oblicua-canvas/export/code` y `/css`), que no necesitan el motor del lienzo. Las respuestas se cortan en 60 000 caracteres.
- **`export_svg` pasa a M4:** el SVG necesita medir y dibujar los textos con el motor del lienzo, que el servidor no tiene; va junto con las capturas.
- `create_page` de Pizarra usa el mismo fondo claro que las plantillas del editor.
- `mcp` puede usar `@oblicua-canvas/export` (reglas de límites).

## Consecuencias

- El MCP tiene 24 herramientas: 11 de lectura (también con "Puede ver") y 13 que editan.
- El Worker pesa 2,84 MB comprimido; el motor del lienzo sigue afuera.
- Las imágenes del código exportado salen como nombres de archivo, sin los bytes.
- Publicado el 2026-12-14 (servidor `7851dfec`) y probado en producción con un archivo nuevo: página de Pizarra, diagrama de flujo con conectores y textos, nota y comentario del agente.
