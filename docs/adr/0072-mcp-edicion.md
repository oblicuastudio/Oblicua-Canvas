# ADR 0072: El MCP edita (M2)

- **Estado:** Aceptada
- **Fecha:** 2026-12-13

## Contexto

M1 (ADR 0071) dejó el MCP de Oblicua Canvas en el servidor de sync, con herramientas de lectura. M2 suma las que editan, para que un agente arme pantallas en un archivo compartido y quienes lo tienen abierto lo vean en vivo ([plan](../informes/plan-mcp.md)).

## Decisión

- **Un pedido, un paso:** cada herramienta abre el documento de la sala en un Loro propio (`openLoroSession`), corre su cambio como **un solo comando del núcleo** (`mcp.turn`) con las reglas de siempre (auto-layout, estilos y variables, medida de textos) y manda a la sala solo lo nuevo (`export` desde la versión con que empezó). Si algo falla (un color mal escrito, una propiedad inválida), no se manda nada.
- **El hub aplica el cambio como un miembro más:** `applyDocumentUpdate` lo importa en la sala, lo reenvía a todos los conectados y guarda enseguida.
- **Herramientas:** `create_nodes` (varias capas con hijos, en la primera página, en otra o dentro de un contenedor), `update_nodes` (solo los campos que se pasan; también `styles` y `variables`, por id o por nombre), `move_nodes`, `delete_nodes`, `group_nodes`, `create_instance` y `create_page` (de Diseño o de Pizarra). Con un enlace de solo ver no aparecen.
- **Campos simples para el agente:** `x`, `y`, `width`, `height`, `rotation`, colores en hex (`fill`, `stroke`, uno o varios), `cornerRadius`, texto y tipografía (`text`, `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`…), `layout` (auto-layout) y `sizing` (fijo, hug o fill dentro de un auto-layout). Para lo demás, `props` acepta propiedades del formato tal cual y el núcleo las valida. Como en el editor: formas grises, marcos blancos y texto y líneas en un color que se lee sobre lo que tienen detrás. Como en Figma, dar un ancho o un alto a un auto-layout lo deja fijo en ese eje.
- **Textos aproximados:** el servidor no tiene el motor del lienzo, así que mide los textos con un ancho medio por carácter y el alto por líneas. El editor los vuelve a medir con la fuente real al abrir el archivo.
- **Auto-layout de verdad:** el servidor usa Taffy, como el editor. En Node se carga como siempre; en Cloudflare, Wrangler importa el WASM como módulo y se inicia de forma sincrónica (`layout-worker.ts`).
- **Presencia del agente:** después de cada cambio el agente aparece en la sala como **"Agente IA (MCP)"**, con su cursor en la esquina de lo que hizo y eso elegido (solo las capas de más arriba). Lo escribe el hub en la presencia de la sala (`announce`) y vence como cualquier otra.

## Consecuencias

- No hay `undo`: cada pedido es un documento nuevo en el servidor, sin historial propio. Lo que haga el agente se revierte con otro pedido o con el historial de versiones del editor.
- Los cambios del agente no entran en el historial de deshacer de las personas (como los de cualquier colaborador).
- Cada pedido de edición agrega un par nuevo al vector de versiones de Loro.
- El Worker pesa 2,8 MB comprimido con el MCP y Taffy.
- Notas, formas con texto, conectores, comentarios y código quedan para M3.
- Al publicar el servidor, una sala que tiene gente conectada puede seguir con el código anterior hasta que se vacía (el 2026-12-13, una sala abierta desde antes siguió sin las herramientas nuevas y una nueva ya las tenía). Para probar algo recién publicado, conviene usar un archivo compartido nuevo o cerrar el que está abierto.
