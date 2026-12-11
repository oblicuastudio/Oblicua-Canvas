# ADR 0057: Cuentas propias de Oblicua Canvas

- **Estado:** Aceptada
- **Fecha:** 2026-12-11
- **Reemplaza:** la parte de identidad del ADR 0055 (entrar con la cuenta de OBLICUA AI). Los documentos en la nube del ADR 0055 siguen igual.

## Contexto

El ADR 0055 usaba la cuenta de OBLICUA AI (Supabase). Al probarlo, entrar con Google llevaba a la web de OBLICUA AI y no volvía a Canvas: Supabase solo vuelve a las direcciones de su lista, y la del editor no estaba. Agregarla pedía tocar la configuración del proyecto de OBLICUA AI.

El equipo decidió (2026-12-11) que Oblicua Canvas tenga **su propia cuenta**, aparte. Se crea y se usa sin salir de Canvas.

## Decisión

**Cuentas con mail y contraseña, en el servidor de Oblicua Canvas**, sin servicios externos:

- `POST /api/cuenta/registro` crea la cuenta y `POST /api/cuenta/entrar` entra. Las dos devuelven una sesión.
- **Contraseña:** PBKDF2-SHA256 con 100.000 iteraciones y sal aleatoria, con Web Crypto. Nunca se guarda la contraseña.
  - Al menos 8 caracteres.
  - El mail se guarda en minúsculas y no se repite.
  - Después de 8 intentos fallidos seguidos, la entrada se bloquea 15 minutos.
- **Sesión:** un token `s1.<payload>.<firma>` firmado con HMAC-SHA256 y el secreto del servidor, con `{ sub, email, name, exp }`. Dura 30 días. Es distinto de los tokens de los enlaces, que no sirven como sesión.
- **Dónde se guardan las cuentas:**
  - En Cloudflare, en un Durable Object por mail (`usuario:<mail>`, la misma clase `OblicuaAccount`), así registrarse dos veces a la vez no se pisa.
  - En Node, en `<datos>/usuarios/<sha256 del mail>.json`, creado con `wx`.
- **El editor:**
  - "Iniciar sesión" abre un diálogo con "Entrar" y "Crear una cuenta".
  - La sesión queda en el navegador (`oblicua-canvas.cuenta`) y se comparte entre pestañas.
  - Si el servidor dice que la sesión ya no vale (401), se cierra.
- Se quitaron `@supabase/supabase-js`, el verificador de Supabase y la clave de prueba de las E2E. Las pruebas crean cuentas de verdad contra el servidor de las pruebas.

## Consecuencias

- **No se puede recuperar la contraseña** todavía: hace falta mandar mails, y no hay un servicio de correo. El diálogo lo avisa al crear la cuenta.
- No se confirma el mail: cualquiera puede crear una cuenta con un mail que no es suyo, aunque no gana acceso a nada de otra persona.
- Cambiar `OBLICUA_SYNC_SECRET` cierra todas las sesiones, además de invalidar los enlaces.
- Las cuentas creadas con OBLICUA AI no existían en Canvas (nadie llegó a usarlas), así que no hubo nada que migrar.
