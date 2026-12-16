# Plan: IA para todos, fotos y plugins de terceros

- **Fecha:** 2026-12-15
- **Estado:** Iconify (ADR 0081) y la IA gratis (ADR 0082) están hechas; los números medidos están en el ADR 0082. Fotos y plugins, pendientes.

## 1. IA gratis para todos, con tope

**Proveedor propuesto: Workers AI, de Cloudflare**, donde ya vive el servidor. Precios leídos el 2026-12-15 en [su página](https://developers.cloudflare.com/workers-ai/platform/pricing/):

- Regala 10.000 "neurons" por día a la cuenta entera.
- En el plan gratuito de Cloudflare, al llegar al límite los pedidos fallan y **no se cobra nada**.
- En el plan pago, lo que pasa de ahí cuesta USD 0,011 cada 1.000.

| Uso                                                     | Modelo de referencia | Costo estimado      |
| ------------------------------------------------------- | -------------------- | ------------------- |
| Corregir textos (1.500 tokens de ida y 1.500 de vuelta) | `gemma-4-26b-a4b-it` | unas 55 neurons     |
| Una imagen de 1024 × 1024, 4 pasos                      | `flux-1-schnell`     | de 58 a 173 neurons |

La página no aclara si el precio por paso es por imagen o por mosaico; por eso el rango. Se mide antes de publicar.

**Topes, aplicados en el servidor antes de llamar al modelo:**

| Tope                     | Textos                               | Imágenes                            |
| ------------------------ | ------------------------------------ | ----------------------------------- |
| Por persona y por día    | 20                                   | 3                                   |
| De toda la app y por día | 4.000 neurons (unas 70 correcciones) | 5.000 neurons (de 29 a 86 imágenes) |

- Los topes de toda la app suman 9.000: dentro de lo gratuito, con margen.
- Hace falta entrar con la cuenta de Canvas. Como el mail todavía no se confirma, alguien podría crear varias: por eso **el tope que cuida la plata es el de toda la app**, no el de cada persona.
- El cupo se reserva antes de generar y se devuelve si falla. Al agotarse, el editor lo dice y cuándo se renueva.
- Un interruptor en el servidor apaga la IA gratuita sin publicar de nuevo.
- Quien quiera más conecta OBLICUA AI con su cuenta y sus créditos, como hoy.

**Qué hace:** corregir ortografía, mejorar, acortar, cambiar el tono y traducir los textos de las capas elegidas o de la página, con vista previa de antes y después, y un solo paso para deshacer. También renombrar capas. Las imágenes entran como las de OBLICUA AI.

**Privacidad:** los textos elegidos salen hacia Cloudflare. El editor lo avisa la primera vez.

## 2. Banco de fotos

**Proveedor propuesto: Pexels.** La [API](https://www.pexels.com/api/documentation/) es gratis, con 200 pedidos por hora y 20.000 por mes para toda la app (se puede pedir más). Pide un enlace visible a Pexels y nombrar al fotógrafo cuando se pueda.

- La clave vive en el servidor, nunca en el editor.
- Las búsquedas repetidas salen de una copia guardada y hay un límite por persona.
- Las fotos entran achicadas a 2048 px (ADR 0077), con su autor guardado en la capa.
- **Lo hace el equipo:** crear la clave en Pexels y cargarla como secreto del servidor.

## 3. Plugins de terceros

El motor ya existe y está aislado (ADR 0010 y 0043). Antes de abrirlo hace falta lo que ese ADR dejó pendiente:

1. Una revisión de seguridad del puente y del iframe.
2. Permisos a la vista al instalar: qué páginas lee y a qué sitios se conecta.
3. API v1.1: exportar imágenes, guardar datos propios y trabajar con componentes, variables y estilos.
4. Un directorio con plugins **revisados por el equipo** antes de aparecer, con versión fija y un botón para retirarlos.

Los plugins de Figma no funcionan tal cual: la API es parecida, pero no la misma.

## Orden

1. IA de textos con los topes.
2. Imágenes gratis con los mismos topes.
3. Fotos.
4. Plugins de terceros.
