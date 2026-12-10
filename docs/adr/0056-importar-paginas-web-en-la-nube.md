# ADR 0056: Importar páginas web en lo publicado

- **Estado:** Aceptada
- **Fecha:** 2026-12-10
- **Referencia:** ADR 0053 (importar páginas web), ADR 0054 (publicación en Cloudflare), ADR 0055 (cuentas)

## Contexto

La importación de páginas web (ADR 0053) usa un Chromium del lado del servidor. El servidor publicado es un Worker de Cloudflare, que no trae navegador, así que en la versión publicada respondía 501. El equipo pidió que también funcione ahí (2026-12-10).

## Decisión

**El navegador de Cloudflare (Browser Run)** con `@cloudflare/playwright` (Apache-2.0), que es Playwright adaptado a Workers:

- `wrangler.toml` suma `browser = { binding = "BROWSER" }` y la bandera `nodejs_compat`, que pide el paquete.
- La captura se partió en tres:
  - **`web-capture-core.ts`:** la lógica común, sin APIs de Node.
  - **`web-capture.ts`:** Node, con el Chromium de Playwright y el DNS del sistema.
  - **`web-capture-worker.ts`:** Cloudflare, con Browser Run y DNS sobre HTTPS para seguir bloqueando las redes privadas.
- El extractor (`web-extract.js`) se importa como texto en el Worker, con una regla `Text` de Wrangler. En Node se lee del disco.
- Las imágenes se bajan con `fetch` en los dos entornos, siguiendo las redirecciones a mano: cada destino se revisa antes de pedirlo.
- **Importar pide la cuenta en lo publicado.** El navegador de Cloudflare tiene un cupo diario gratis, y así nadie lo gasta desde afuera:
  - El editor manda el token de la sesión.
  - Sin sesión, el servidor responde 401 y el editor abre "Iniciar sesión".
  - En Node, en local, no hace falta la cuenta.

Prueba en el servidor publicado, sin cuenta todavía: la landing de OBLICUA AI llegó completa en 25 s, con 1.321 capas y 88 imágenes. El Worker pesa 2,4 MB comprimido, dentro del tope del plan gratuito (3 MB).

## Consecuencias

- El plan gratuito de Browser Run limita el tiempo de navegador por día y los navegadores a la vez. Si se termina, el servidor responde 503 con un mensaje para intentarlo más tarde.
- Si el uso crece, el próximo paso es el plan pago de Workers. No está decidido.
- El tamaño del Worker quedó cerca del tope gratuito: lo próximo que se le sume hay que medirlo.
