# ADR 0036: Servidor de sync y compartir con enlaces

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.3, §4.11 y §9 (H19); amplía ADR 0005 y 0019

## Contexto

Hasta la Fase 2, cada documento vive en el dispositivo (IndexedDB) y se sincroniza entre pestañas del mismo navegador. H19 abre la Fase 3: editar entre personas, en tiempo real, sin perder lo local primero.

Hacía falta decidir:

- qué servidor y qué protocolo;
- cómo se dan los permisos sin cuentas;
- cómo se comparte desde el editor y qué pasa al abrir un enlace;
- qué hace el editor con un enlace de solo lectura;
- qué pasa sin conexión.

## Decisión

**Servidor (`apps/sync-server`, ver su [README](../../apps/sync-server/README.md)):**

- Habla `loro-protocol` 0.3.0, el de `loro-websocket` (MIT). Así el cliente es el oficial de Loro y no un protocolo propio.
- La lógica de salas (`RoomHub`) no depende del transporte. Corre en Node (también en Docker) y, con otra entrada, en Cloudflare Durable Objects. La versión de Workers compila, pero no está desplegada porque falta la cuenta.
- Cada sala guarda un snapshot de Loro (en disco, o en el almacenamiento del Durable Object). La presencia va por una sala efímera (`%EPH`) con el mismo id y no se guarda.

**Permisos con enlaces firmados (capability tokens):**

- Un token es `v1.<payload>.<firma>`: la sala, el permiso (`read` o `write`) y un vencimiento opcional, firmados con HMAC-SHA256. Quien tiene el token tiene el permiso.
- No hay cuentas ni base de datos de enlaces. La contra: un enlace no se puede revocar solo; para eso hay que cambiar el secreto, y caen todos.
- `POST /api/rooms` crea una sala y devuelve su token de edición sin vencimiento, que es la llave de la sala. `POST /api/rooms/:id/links` crea enlaces nuevos con esa llave.
- Un enlace de lectura recibe todo, pero el servidor rechaza sus cambios y su presencia.

**Cliente (`@oblicua-canvas/sync`):**

- `openRemote(doc, link)` conecta el mismo `LoroDoc` de la sesión con la sala y devuelve la conexión enseguida, sin esperar. Lo ajeno entra por Loro y la sesión lo convierte en parches, igual que entre pestañas: no pasa por el historial propio.
- Estados: `connecting`, `connected`, `disconnected` (el cliente reintenta solo y manda lo pendiente al volver) y `denied` (el servidor rechazó el enlace; no reintenta).
- El repositorio del dispositivo recuerda la sala de cada documento compartido (`remote` en su registro, que la compactación conserva). Al abrirlo, se conecta solo.
- `openDocument({ room })` abre un enlace:
  - Si el dispositivo ya tiene esa sala, abre la copia local y se conecta. De dos enlaces a la misma sala se queda con el que da más: edición antes que lectura, y el que dura más.
  - Si no la tiene, la baja del servidor, espera su contenido y la guarda en el dispositivo, con un tope de 20 s. Si el servidor rechaza el enlace, da `RemoteDeniedError`; si no contesta, `RemoteTimeoutError`.
- El permiso se lee del token, sin verificarlo, solo para la interfaz. Quien lo verifica es el servidor.

**Solo lectura en el núcleo:** `Session.setReadOnly(true)`. En solo lectura:

- Los comandos y los gestos corren y se revierten enseguida. Devuelven su resultado, pero el documento no cambia y no se emite nada.
- Deshacer y rehacer no hacen nada.
- Los cambios ajenos siguen entrando.

Se eligió no tirar un error para no tener que proteger cada uno de los lugares de la interfaz que ejecutan comandos. Si se escapa alguno, no rompe nada: no hace nada.

**Interfaz (como en Figma):**

- **Compartir** en la barra superior abre un diálogo:
  - La primera vez, sube el documento a una sala nueva.
  - Después, crea enlaces para **ver** o para **editar**, con vencimiento (nunca, 1, 7 o 30 días), y los copia al portapapeles. Si el navegador no deja copiar, el enlace queda a la vista y seleccionado.
  - Con permiso de lectura, ofrece copiar el mismo enlace de lectura.
- **Enlaces:** `https://<editor>/#sala=<id>&token=<token>`.
  - Sala y token van en el **fragmento**, que el navegador no manda al servidor que sirve el editor: el token no queda en sus registros. También se aceptan en la consulta.
  - Una vez abierto el enlace, salen de la barra de direcciones (el documento ya está en el dispositivo, y al recargar se abre solo).
  - Pegar otro enlace en la misma pestaña lo abre.
- **Solo lectura:**
  - una marca "Solo lectura" junto al nombre;
  - solo las herramientas Mover y Mano;
  - el panel de propiedades se ve, pero deshabilitado.
- **Barra de estado:** Conectado, Conectando…, Sin conexión (los cambios se envían al volver) o El enlace no es válido.
- **Un enlace que no se puede abrir** lo explica y ofrece volver a los documentos propios.
- **Servidor:** `VITE_OBLICUA_SYNC_URL` al compilar; sin ella, `ws://localhost:8787`. La API HTTP está en la misma dirección, con `http(s)`.

**Pruebas:**

- Unitarias: el modo solo lectura de la sesión; estados, enlaces y API del cliente; abrir una sala con y sin copia local; enlaces rechazados y sin servidor; el repositorio que recuerda la sala.
- E2E en los tres motores, con el servidor de Node levantado por Playwright y cada persona en un contexto aparte del navegador:
  - compartir, abrir en otro equipo, editar los dos, deshacer solo lo propio y recargar;
  - un enlace para ver que no deja editar pero recibe los cambios;
  - un enlace inválido.

## Consecuencias

- Oblicua Canvas ya se puede usar entre varias personas con un servidor propio (Node o Docker). Sin conexión se sigue editando, y al volver se mezcla.
- Cualquiera puede crear salas en el servidor: antes de exponerlo públicamente hacen falta cuentas, cuotas y límites (ver el README del servidor).
- Un enlace no se puede revocar uno por uno. Si hace falta, el camino es una lista de tokens revocados en el servidor, o cuentas.
- La interfaz de solo lectura deshabilita todo el panel de propiedades, incluida la exportación. El modo desarrollador (H22) va a dar a quien solo ve una vista para inspeccionar y exportar.
- Las variables, los estilos y las propiedades de componente siguen siendo listas en la raíz: con dos personas cambiándolos a la vez, gana la última lista entera. Hay que pasarlos a mapas por id con la colaboración (H20 o H21).
- Pendientes externos: desplegar en Cloudflare (falta la cuenta) y un dominio con TLS para el servidor de Node.

## Alternativas descartadas

- **y-websocket o Hocuspocus:** Oblicua Canvas ya está sobre Loro (ADR 0005); habría que traducir entre CRDT.
- **Liveblocks u otro servicio pago:** depende de un tercero y cuesta dinero; el proyecto no tiene presupuesto.
- **Cuentas desde el principio:** es mucho trabajo, y con tokens firmados alcanza para empezar. Las cuentas se suman sin cambiar el protocolo: el servidor va a verificar una sesión además del token.
- **Token en la consulta (`?token=`):** el servidor del editor lo vería en sus registros.
- **Que el núcleo tire un error en solo lectura:** obliga a proteger cada lugar de la interfaz que ejecuta comandos.
