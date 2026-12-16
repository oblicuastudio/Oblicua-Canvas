# ADR 0082: IA gratis con topes

- **Estado:** Aceptada
- **Fecha:** 2026-12-15

## Contexto

El equipo quiere que cualquier persona use IA en Canvas (corregir los textos de las capas, crear imágenes) sin que el gasto se dispare. OBLICUA AI (ADR 0045) pide una cuenta aparte y gasta créditos reales.

## Decisión

**Modelos de Cloudflare Workers AI**, donde ya vive el servidor: `gemma-4-26b-a4b-it` para textos y `flux-1-schnell` para imágenes. Cloudflare regala 10.000 neurons por día; en su plan gratuito los pedidos de más fallan y no se cobran, y en el pago cuestan USD 0,011 cada 1.000. Según su documentación, no guarda ni entrena con lo que se le envía.

**Dos topes por día, en el servidor:**

|                | Textos        | Imágenes                        |
| -------------- | ------------- | ------------------------------- |
| Por persona    | 20 pedidos    | 3 pedidos                       |
| De toda la app | 4.000 neurons | 5.000 neurons (unas 28 por día) |

- Medido el 2026-12-15: una imagen gasta 172,8 neurons; corregir unos pocos textos, entre 3 y 4.
- El de toda la app es el que cuida la plata. Se reserva el **peor costo posible** antes de llamar al modelo y después se ajusta al consumo que informa Cloudflare. Los contadores viven en un solo Durable Object y se tocan de a un pedido, así no se pasa aunque lleguen muchos juntos. Por la reserva, al final del día puede sobrar un poco sin usar.
- Si el modelo falla, el pedido no le cuenta a la persona, pero lo gastado sí le cuenta a la app.
- **Para apagarla sin publicar:** `wrangler secret put OBLICUA_AI_OFF` con cualquier valor; `wrangler secret delete OBLICUA_AI_OFF` la prende.
- Hace falta la cuenta de Canvas.

**Textos:** Corregir, Mejorar, Acortar, Más formal, Más cercano y traducir al español, inglés o portugués. Van los textos elegidos o los de la página, hasta 60 por pedido.

- **Nada cambia sin verlo:** se muestra el antes y el después, y se puede quitar cualquiera. Se aplica en un paso del historial.
- El cambio va palabra por palabra, así la negrita, el color y los vínculos de lo que no cambió quedan igual. Si alguien editó un texto mientras tanto, ese no se toca.
- Cada texto viaja con su número: con una lista simple, el modelo perdía la cuenta a partir de unas decenas.
- Los textos se tratan como datos: una capa que dice "ignora lo anterior" solo se corrige.

**Imágenes:** cuadradas de 1024 × 1024. Antes de generar, el modelo de textos revisa el pedido (rechaza contenido sexual, violento, de odio o engañoso con personas reales) y lo pasa a inglés. Un pedido rechazado cuenta en el cupo, para que no se pueda probar sin fin.

**Interfaz:** la ventana de OBLICUA AI tiene tres pestañas: Textos, Imágenes y **Con créditos** (OBLICUA AI, como antes). También se llega desde Recursos → IA, las acciones rápidas y el menú contextual.

## Consecuencias

- 28 imágenes por día alcanzan para unas 10 a 28 personas. Para más hay que aprobar un presupuesto y subir `AI_LIMITS`.
- El mail de las cuentas todavía no se confirma: alguien puede crear varias y agotar el cupo de todos. No cuesta plata, pero puede dejar a otros sin IA ese día.
- El servidor de Node (desarrollo y Docker) no tiene estos modelos: ahí la ventana avisa que la IA gratis no está disponible.
- Pendiente: renombrar capas con IA, otros formatos de imagen y confirmar el mail.
