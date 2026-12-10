# ADR 0054: Publicación en Cloudflare

- **Estado:** Aceptada
- **Fecha:** 2026-12-10
- **Referencia:** ADR 0036 (servidor de sync), ADR 0045 (puente con OBLICUA AI), ADR 0047 (uso personal gratis), ADR 0053 (importar páginas web)

## Contexto

Hasta ahora Oblicua Canvas corría solo en local (`pnpm dev` y el servidor de Node). Para usarlo todos los días desde cualquier computadora hace falta publicar dos cosas:

- el editor, que es una web estática;
- el servidor de colaboración y del puente con OBLICUA AI, que usa WebSockets y guarda las salas.

La meta es que sea gratis mientras sea para uso personal.

## Decisión

Las dos cosas van a la cuenta de Cloudflare de Oblicua Studio, en el plan gratuito:

- **Servidor:** `https://oblicua-canvas-sync.oblicua-canvas-sync-server.workers.dev`. Es el Worker de `apps/sync-server` con un Durable Object por sala, guardado en SQLite. El secreto de los tokens se guarda con `wrangler secret` y no está en el repositorio. CORS solo acepta al editor publicado.
- **Editor:** `https://oblicua-canvas.oblicua-canvas-sync-server.workers.dev`. Es un Worker que solo sirve los archivos de `apps/web/dist` (`apps/web/wrangler.toml`). Se compila con `VITE_OBLICUA_SYNC_URL` apuntando al servidor. Cloudflare Pages quedó dentro de Workers, y para un proyecto nuevo esto es lo que recomienda.

Para que el servidor funcione en Workers hicieron falta dos ajustes:

- **Loro:** `loro-crdt` se usa en su versión `bundler` (un alias en `wrangler.toml`), que carga el WASM como módulo. La versión `browser`, la que elige Wrangler, lo busca con `fetch` y no funciona en Workers.
- **Mensajes binarios:** con `compatibility_date` 2026 llegan como `Blob`. El socket se pone en `binaryType = 'arraybuffer'` para que el hub reciba los bytes enseguida y en orden.

Se probó con dos clientes de verdad contra el servidor publicado: sala, sincronización, enlace de lectura y presencia.

## Consecuencias

- Importar páginas web no está disponible en lo publicado: el servidor responde 501, porque Workers no tiene Chromium. Sigue funcionando con el servidor de Node en local.
- Cualquiera que tenga la dirección del editor puede crear salas: todavía no hay cuentas ni cuotas.
- Si aparecen cuentas, los topes del plan gratuito (pedidos, almacenamiento de Durable Objects) son el primer límite a mirar.
- Un dominio propio se agrega en los dos `wrangler.toml` (`routes`). Si cambia la dirección del editor, también hay que cambiar `OBLICUA_SYNC_ORIGIN`.
- Publicar una versión nueva:
  1. `VITE_OBLICUA_SYNC_URL=wss://oblicua-canvas-sync.oblicua-canvas-sync-server.workers.dev pnpm build`
  2. `npx wrangler@4.172.1 deploy --config apps/web/wrangler.toml`, desde fuera del workspace, porque npx no entiende `workspace:`.
  3. Si cambió el servidor: `npx wrangler@4.172.1 deploy` en `apps/sync-server`.
