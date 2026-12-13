# @oblicua-canvas/sync-server

Servidor de sincronización de Oblicua Canvas (H19). Mantiene los documentos de cada sala con Loro (CRDT), los retransmite entre quienes están conectados, los guarda, y reparte permisos con enlaces firmados. Corre en Node (o Docker) y, con otra entrada, en Cloudflare Workers.

Habla el protocolo `loro-protocol` 0.3.0, el mismo que el cliente oficial `loro-websocket` 0.6.2 (`LoroWebsocketClient`) con los adaptadores de `loro-adaptors` 0.6.1: `LoroAdaptor` para el documento y `LoroEphemeralAdaptor` para la presencia (cursores, selección). Todo MIT.

Se parece al `SimpleServer` que trae `loro-websocket`, pero ese está pensado para pruebas locales: abre su propio puerto, no se puede compartir con una API HTTP y no corre en Cloudflare. Este servidor tiene la lógica separada del transporte (`src/hub.ts`) y adapta código del `SimpleServer` (MIT, con la licencia citada en el archivo).

## Estructura

| Archivo               | Qué hace                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `src/hub.ts`          | `RoomHub`: salas, permisos, relevo, fragmentos, guardado y descarga. No depende del transporte.   |
| `src/storage.ts`      | Interfaz `Storage` y `MemoryStorage`.                                                             |
| `src/storage-file.ts` | `FileStorage`: un archivo por sala en una carpeta (solo Node).                                    |
| `src/tokens.ts`       | Tokens de los enlaces, firmados con HMAC-SHA256 (Web Crypto).                                     |
| `src/http.ts`         | API HTTP sobre `Request`/`Response`, compartida por Node y Workers.                               |
| `src/oblicua.ts`      | Puente con OBLICUA AI (ADR 0045): reenvía `tools/call` permitidos y descarga resultados firmados. |
| `src/node.ts`         | Entrada de Node/Docker: HTTP + WebSocket (`ws`) en un solo puerto. Exporta `startServer`.         |
| `src/worker.ts`       | Entrada de Cloudflare: Worker + Durable Object `OblicuaRoom`.                                     |
| `src/worker-types.ts` | Los pocos tipos de Workers que se usan, declarados a mano.                                        |

## Variables de entorno (Node y Docker)

| Variable              | Por defecto | Descripción                                                                                                                |
| --------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                | `8787`      | Puerto HTTP y WebSocket.                                                                                                   |
| `OBLICUA_SYNC_SECRET` | (ninguno)   | Secreto con el que se firman los tokens. **Obligatorio**: el servidor no arranca sin él, salvo con `NODE_ENV=development`. |
| `OBLICUA_SYNC_DATA`   | `./data`    | Carpeta donde se guarda cada sala. En Docker es `/data`.                                                                   |
| `OBLICUA_SYNC_ORIGIN` | `*`         | Origen permitido por CORS para el navegador (por ejemplo `https://editor.ejemplo.com`).                                    |
| `OBLICUA_WEB_CAPTURE` | (activa)    | `0` apaga la importación de páginas web. Necesita Chromium: `npx playwright install chromium` (ADR 0053).                  |

El secreto tiene que ser largo y aleatorio (32 caracteres o más, por ejemplo `openssl rand -base64 32`). Quien lo conozca puede fabricar enlaces de cualquier sala; si se cambia, todos los enlaces existentes dejan de valer.

## Correr en local

Desde la raíz del monorepo:

```bash
pnpm install
NODE_ENV=development pnpm --filter @oblicua-canvas/sync-server start      # secreto de desarrollo
OBLICUA_SYNC_SECRET=<secreto> pnpm --filter @oblicua-canvas/sync-server start
pnpm --filter @oblicua-canvas/sync-server dev                             # reinicia al editar (necesita OBLICUA_SYNC_SECRET o NODE_ENV=development)
```

Node 26 ejecuta los `.ts` directamente, sin compilar. El MCP usa paquetes del repositorio que importan sin extensión: por eso el servidor arranca con el gancho `--import ./src/resolve-ts.ts` (ya está en los scripts). Para probar:

```bash
curl http://localhost:8787/health
curl -X POST http://localhost:8787/api/rooms
```

Tests y chequeos:

```bash
pnpm exec vitest run --project @oblicua-canvas/sync-server
pnpm --filter @oblicua-canvas/sync-server typecheck
```

Los tests de integración levantan el servidor real en un puerto libre y lo usan con el cliente oficial (convergencia entre dos clientes, solo lectura, persistencia tras reiniciar, presencia, documentos grandes en fragmentos).

## Docker

El contexto del build es la raíz del monorepo, porque necesita el lockfile:

```bash
docker build -f apps/sync-server/Dockerfile -t oblicua-canvas-sync .
docker run -d --name oblicua-canvas-sync -p 8787:8787 \
  -e OBLICUA_SYNC_SECRET=<secreto largo> \
  -v oblicua-canvas-data:/data \
  oblicua-canvas-sync
curl http://localhost:8787/health
```

La imagen parte de `node:26-alpine`, instala solo las dependencias de producción de este paquete, corre como el usuario `node` (no root) y guarda las salas en el volumen `/data`. Expone el puerto `8787` y tiene un `HEALTHCHECK` sobre `/health`. Con `docker stop` (SIGTERM) guarda todas las salas antes de salir.

Delante conviene poner un proxy con TLS (Caddy, nginx, Traefik) para que el editor use `wss://`; el proxy tiene que dejar pasar las actualizaciones de WebSocket.

## Cloudflare Workers (publicado, ADR 0054)

Publicado en `https://oblicua-canvas-sync.oblicua-canvas-sync-server.workers.dev`. Hay un Durable Object (`OblicuaRoom`) por sala; el Worker manda cada WebSocket al objeto que corresponde con `idFromName(roomId)`, y el objeto guarda el snapshot en su `state.storage` (partido en trozos de 120 KiB por el límite de 128 KiB por valor).

Para desplegarlo:

1. `wrangler login` (o `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en CI). No hace falta `account_id` en `wrangler.toml`.
2. `wrangler secret put OBLICUA_SYNC_SECRET` desde `apps/sync-server`.
3. Opcional: `OBLICUA_SYNC_ORIGIN` en `[vars]`, y un dominio propio en `wrangler.toml`.
4. `wrangler deploy`.

Diferencia con Node: el cliente tiene que **agregar la sala a la URL**, porque el Worker la necesita para elegir el objeto antes de que llegue el primer mensaje: `wss://<host>/?room=<roomId>`. En Node el parámetro se ignora.

Al desplegar se resolvieron dos cosas: `loro-crdt` se usa en su versión `bundler` (alias en `wrangler.toml`), porque la `browser` busca su WASM con `fetch`, y el socket se pone en `binaryType = 'arraybuffer'`, porque con fechas de compatibilidad recientes los binarios llegan como `Blob`. Falta medir la memoria de un objeto con documentos grandes.

## Tokens de los enlaces

Un enlace para compartir es un _capability token_: quien lo tiene, tiene el permiso. No hay cuentas ni base de datos de enlaces. El token lleva la sala, el permiso y, opcionalmente, el vencimiento, y va firmado.

```
v1.<payload en base64url>.<firma en base64url>
```

- `payload` es JSON: `{ "roomId": "...", "permission": "read" | "write", "expiresAt": 1767225600000 }`. `expiresAt` (milisegundos desde la época) es opcional; sin él no vence.
- `firma` es HMAC-SHA256, con `OBLICUA_SYNC_SECRET`, del texto `v1.<payload en base64url>`.
- Se verifica con `crypto.subtle.verify` (comparación en tiempo constante). Una firma alterada, un token mal formado, vencido o de otra sala se rechaza.

El cliente manda el token como `auth` al unirse a una sala (`auth: new TextEncoder().encode(token)`). El servidor verifica la firma, que el `roomId` del token sea el de la sala a la que se une, y le da el permiso del token:

- `write`: puede mandar cambios, que se aplican, se guardan y se relevan al resto.
- `read`: recibe todo, pero sus cambios al documento se rechazan con el estado `PermissionDenied` (3) y no se aplican ni se relevan. Sí puede mandar presencia (H20): su cursor se ve, como en Figma. La presencia no se guarda.

El token se revisa al unirse. Un enlace que vence mientras la conexión sigue abierta no la corta; al reconectar ya no entra.

## API HTTP

Todas las respuestas son JSON y llevan cabeceras CORS (`Access-Control-Allow-Origin` según `OBLICUA_SYNC_ORIGIN`, `*` por defecto). Las peticiones `OPTIONS` se contestan con 204.

| Método y ruta               | Autorización                                        | Respuesta                                                                           |
| --------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `GET /health`               | ninguna                                             | `200 { "ok": true }`                                                                |
| `POST /api/rooms`           | ninguna (por ahora)                                 | `201 { "roomId": "<uuid>", "token": "..." }` con un token de escritura              |
| `POST /api/rooms/:id/links` | `Authorization: Bearer <token de escritura de :id>` | `201 { "token": "..." }`                                                            |
| `POST /api/web/capturar`    | ninguna                                             | cuerpo `{ url, width }`; `200` con la estructura de la página (solo Node, ADR 0053) |

## MCP (ADR 0071)

`POST /mcp` es el MCP de Oblicua Canvas (Streamable HTTP, sin estado, respuestas JSON) para que un agente lea y edite el documento de una sala (ADR 0072: cada cambio se aplica a la sala y se reenvía a los conectados). El permiso es el token de un enlace de "Compartir": en `Authorization: Bearer <token>` o en la ruta, `POST /mcp/<token>`. Con un token de solo ver no aparecen las herramientas que editan. En el editor, **Compartir → Conectar un agente (MCP)** arma la dirección.

```bash
claude mcp add --transport http oblicua-canvas https://oblicua-canvas-sync.oblicua-canvas-sync-server.workers.dev/mcp/<token>
```

Cuerpo de `POST /api/rooms/:id/links`:

```json
{ "permission": "read", "expiresInSeconds": 86400 }
```

`permission` es `"read"` o `"write"`; `expiresInSeconds` es opcional (hasta un año). Un enlace nunca dura más que el token que lo creó. Errores: `400` cuerpo inválido, `401` sin token o token inválido, vencido o de otra sala, `403` token de solo lectura, `405` método no permitido.

Cualquiera puede crear salas: no hay cuentas ni cuotas todavía. Es lo que hay que cerrar antes de exponer el servidor públicamente (exigir sesión y limitar salas por persona en `POST /api/rooms`). El token que devuelve `POST /api/rooms` no vence y es la "llave" de la sala: quien lo tiene puede crear más enlaces.

## Conectar un cliente

```ts
import { LoroAdaptor, LoroEphemeralAdaptor } from 'loro-adaptors/loro';
import { LoroWebsocketClient } from 'loro-websocket';

const { roomId, token } = await (await fetch(`${http}/api/rooms`, { method: 'POST' })).json();
const client = new LoroWebsocketClient({ url: `${ws}` }); // en Cloudflare: `${ws}/?room=${roomId}`
const auth = new TextEncoder().encode(token);

const adaptor = new LoroAdaptor(doc);
const room = await client.join({ roomId, crdtAdaptor: adaptor, auth });
await room.waitForReachingServerVersion();

// Presencia (misma sala, otro tipo de CRDT; solo se retransmite):
await client.join({
  roomId,
  crdtAdaptor: new LoroEphemeralAdaptor(store),
  auth,
});
```

## Comportamiento del servidor

- Tipos de CRDT soportados: `%LOR` (documento Loro, persistente) y `%EPH` (presencia, solo en memoria). Cualquier otro (`%YJS`, `%FLO`, `%ELO`...) recibe un `JoinError`.
- Una sala es la pareja `roomId` + tipo de CRDT; cada una tiene su propio estado.
- En la presencia, el servidor recuerda qué claves mandó cada miembro. Cuando se desconecta o deja la sala, las borra y avisa al resto: quien cierra la pestaña desaparece enseguida, sin esperar a que venza (H20).
- Los documentos mayores que un mensaje (256 KiB) se mandan y reciben en fragmentos (`DocUpdateFragmentHeader`/`DocUpdateFragment`). Un lote incompleto se descarta a los 10 segundos con el estado `FragmentTimeout`. El tope de una actualización reensamblada es de 32 MiB.
- Se guarda un snapshot (`doc.export({ mode: 'snapshot' })`) cada 15 segundos si hubo cambios y cuando se va el último miembro. Una sala sin miembros se descarga de memoria a los 30 segundos (en Workers, enseguida).
- `FileStorage` nombra cada archivo con el SHA-256 del tipo de CRDT y el id de la sala, y escribe a un temporal que renombra, así un corte no deja un archivo a medias.
- El latido de texto `"ping"` se contesta con `"pong"`. En Node, además, hay un ping de WebSocket cada 30 segundos que corta las conexiones muertas.

## Límites conocidos

- No hay límite de salas, conexiones ni de tamaño total por sala; hay que ponerlos junto con las cuentas.
- No hay historial: se guarda solo el estado actual de cada sala.
- Un documento Loro se mantiene entero en memoria mientras la sala está cargada.

## Puente con OBLICUA AI

El MCP de OBLICUA AI no acepta pedidos del navegador, así que el editor pasa por acá (ver el [ADR 0045](../../docs/adr/0045-oblicua-ai.md)):

- `POST /api/oblicua`: JSON-RPC `tools/call` de una herramienta habilitada (saldo, modelos, estimar, generar imagen, trabajo, trabajos y cancelar). La clave `obl_…` de la persona va en `Authorization` y se reenvía sin guardarla.
- `GET /api/oblicua/archivo?url=…`: descarga un resultado. Solo acepta URLs firmadas del almacenamiento de OBLICUA.
