# ADR 0055: Cuentas y documentos en la nube

- **Estado:** Aceptada. La identidad (entrar con la cuenta de OBLICUA AI) quedó reemplazada por el ADR 0057, cuentas propias; los documentos en la nube siguen como acá.
- **Fecha:** 2026-12-10
- **Referencia:** ADR 0036 (servidor de sync y enlaces), ADR 0045 (puente con OBLICUA AI), ADR 0054 (publicación en Cloudflare)

## Contexto

Hasta ahora cada documento vivía en el navegador donde se hizo (IndexedDB). Eso traía dos problemas:

- Si se borraban los datos del navegador, se perdía el documento.
- Desde otra computadora solo se llegaba compartiéndolo antes con un enlace.

Para usar Oblicua Canvas todos los días hace falta una cuenta y que los archivos estén en la nube, como en Figma.

El equipo decidió (2026-12-10) dos cosas:

- Se entra **con la cuenta de OBLICUA AI**: una sola cuenta para toda la suite.
- Al entrar por primera vez, **se suben solos** los documentos que ya están en el navegador.

## Decisión

**Identidad: Supabase de OBLICUA AI.**

- El editor usa `@supabase/supabase-js`, que se carga recién cuando hay una sesión o se abre el diálogo. Así no pesa en la carga inicial.
- Usa la dirección y la clave publicable del proyecto de OBLICUA AI. Son públicas: las usa su propia web.
- Se entra con mail y contraseña, o con Google (flujo PKCE).
- La cuenta se crea y la contraseña se recupera en OBLICUA AI. Desde Oblicua Canvas hay enlaces a esas páginas.
- No se tocó código de OBLICUA AI.
- La sesión se guarda con una clave propia (`oblicua-canvas.sesion`).

**El servidor verifica la sesión con las claves públicas del proyecto.**

- Las claves son ES256, del JWKS en `/auth/v1/.well-known/jwks.json`, y se guardan una hora.
- Se revisan el emisor, la audiencia `authenticated`, el rol y el vencimiento.
- No hace falta ningún secreto de OBLICUA.

**Un archivo de la cuenta es una sala del servidor de sync.**

- El contenido viaja y se mezcla como en la colaboración (Loro), y el dispositivo guarda su copia para trabajar sin conexión.
- La cuenta solo lleva la lista: sala, nombre, fecha y una miniatura PNG de hasta 120 KiB.
- API en `/api/cuenta/archivos`: listar, crear o sumar, renombrar, quitar, y la miniatura. Ver `apps/sync-server/src/account-api.ts`.
- Al listar, el servidor firma un token de edición de cada sala: quien tiene el archivo en su cuenta puede editarlo.
- Sumar una sala que ya existe pide su token de edición.
- Tope: 2.000 archivos por cuenta.

**Dónde se guarda la lista:**

- En Cloudflare, en un Durable Object por persona (`OblicuaAccount`, migración `v2`), con un valor por archivo y otro por miniatura.
- En Node, en `<datos>/cuentas/<id>/archivos.json`, con las miniaturas al lado.

**En el editor:**

- El Inicio tiene "Iniciar sesión" en el costado, y con la sesión abierta muestra quién sos y si está subiendo.
- Los archivos de la cuenta se ven junto a los del navegador, con un ícono de nube. Los que todavía no están en este dispositivo se abren bajándolos de su sala.
- Al entrar se suben los documentos del navegador:
  - los que ya estaban en una sala propia se suman a la lista;
  - los que solo estaban acá se suben a una sala nueva;
  - los compartidos solo para ver no se tocan.
- Con la sesión abierta, un documento nuevo sube solo. El nombre y la fecha se actualizan con cada miniatura, y la miniatura se sube cada 30 segundos como mucho.
- Eliminar un archivo de la cuenta lo quita de la cuenta y del dispositivo. La sala sigue existiendo para quien tenga un enlace.

## Consecuencias

- **Google:** para entrar con Google desde el editor publicado, la dirección del editor tiene que estar en las "Redirect URLs" de Supabase de OBLICUA AI. Eso lo agrega el equipo en el panel de Supabase. Con mail y contraseña funciona sin ese paso.
- Las pruebas E2E no usan Supabase: inyectan un cliente de prueba (`window.__oblicuaAuth`), y el servidor de las pruebas confía en una clave de `e2e/fixtures/cuenta-de-prueba.json` (`OBLICUA_AUTH_KEYS`, solo en desarrollo).
- No hay papelera, carpetas ni proyectos: llegan con el rediseño del Inicio.
- Quitar un archivo de la cuenta no borra la sala del servidor. Borrar salas sin dueño queda para después.
- Crear salas sin cuenta (Compartir) sigue abierto como antes. Si hace falta, el próximo paso es exigir cuenta también ahí.
