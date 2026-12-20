# ADR 0086: Avisos de comentarios (la campanita)

- **Estado:** Aceptada
- **Fecha:** 2026-12-20

## Contexto

Los comentarios (ADR 0038) se veían solo con el archivo abierto: nadie se enteraba de que le habían respondido o de que lo necesitaban. Figma lo resuelve con la campanita y las menciones con @. Los comentarios guardan el nombre que eligió cada persona, no su cuenta, y cambiar el formato de archivo para eso pide una aprobación aparte.

## Decisión

- **Sin tocar el formato.** El servidor sabe quiénes tienen cada archivo en su cuenta (ya lo sabía por cuenta; ahora también por sala) y quiénes escribieron en cada hilo. No lee el documento: el editor le avisa al publicar (`POST /api/cuenta/avisos/comentario`).
- **A quién, como en Figma:** un hilo nuevo, a todos los que tienen el archivo; una respuesta, a quienes escribieron en ese hilo; una mención con @, a esa persona (gana sobre las otras). Nunca a quien escribió.
- **Solo con cuenta.** Avisa quien tiene el archivo en su cuenta (es quien puede comentarlo), y solo se puede mencionar a quien también lo tiene. Sin cuenta, comentar sigue igual y no hay campanita.
- **La bandeja** guarda los últimos 200 avisos por cuenta. Topes: 60 comentarios con aviso por hora y por cuenta, 20 menciones por mensaje y un extracto de 140 caracteres.
- **En la interfaz:** la campanita está en el Inicio y en el editor, con el número de los no leídos. Un clic abre el archivo y va al hilo con la herramienta Comentar. Escribir @ en un comentario sugiere a las personas del archivo, con flechas, Enter o Tab. El campo es un combobox solo cuando hay personas para sugerir. Con la cuenta abierta, los comentarios se firman con su nombre, igual que las versiones.
- **Cuándo se leen:** al entrar, cada minuto y al volver a la pestaña. No hay conexión en vivo: alcanza para avisos y no suma carga al servidor.
- **Archivos de antes:** la primera vez que una cuenta lee sus avisos, se la anota en las salas de sus 100 archivos más recientes.
- **Dónde se guarda:** las reglas son funciones puras (`notices.ts`) que aplican igual la memoria (pruebas), el disco (Node) y los Durable Objects (Cloudflare). Las personas de una sala viven en un objeto `sala:<id>`; la bandeja, en el objeto de la cuenta.

## Consecuencias

- Quien abre un enlace para ver, o comenta sin cuenta, no recibe avisos.
- No hay avisos por mail: falta un servicio de correo (pendiente, igual que confirmar el mail).
- Pruebas: `apps/sync-server/src/notices.test.ts` (reglas, API con tres cuentas, topes y disco) y `apps/web/e2e/notices.spec.ts` (dos personas en dos navegadores: mencionar, ir al hilo desde el Inicio y responder).
