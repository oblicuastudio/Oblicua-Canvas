# ADR 0045: Integración con OBLICUA AI

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** [docs/arquitectura.md](../arquitectura.md); servidor de sync (ADR 0036)

## Contexto

OBLICUA AI es el servicio de generación de Oblicua Studio (imágenes, video, audio y 3D), con créditos, planes y topes por cuenta. El equipo quiere usarlo dentro de Oblicua Canvas: describir una imagen y tenerla en el diseño.

OBLICUA AI ya ofrece un servidor MCP (`https://oblicua-ai.vercel.app/api/mcp`), que autentica con claves personales `obl_…` y trae estas herramientas: saldo, modelos, estimar, generar, ver un trabajo y cancelar. Ese endpoint **no acepta pedidos desde el navegador**: no tiene CORS, así que no responde al `OPTIONS` previo ni manda `Access-Control-Allow-Origin`. Hacía falta decidir:

- por dónde pasa el editor para llegar a OBLICUA;
- dónde vive la clave;
- qué entra primero;
- cómo se evita gastar créditos sin querer.

## Decisión

**Un puente en el servidor de Oblicua Canvas** (`apps/sync-server/src/oblicua.ts`), elegido por el equipo en lugar de tocar OBLICUA AI:

- `POST /api/oblicua` reenvía al MCP un JSON-RPC `tools/call`.
  - Solo pasan las herramientas habilitadas: `oblicua_saldo`, `_modelos`, `_estimar`, `_generar_imagen`, `_trabajo`, `_trabajos` y `_cancelar`.
  - La clave viaja en `Authorization: Bearer obl_…` y se reenvía tal cual: no se guarda ni se registra.
  - Lo demás se rechaza (otros métodos, video, audio, 3D, pedidos de más de 16 KB).
- `GET /api/oblicua/archivo?url=…` descarga un resultado cuando el navegador no puede hacerlo directo.
  - Solo acepta URLs firmadas del almacenamiento de OBLICUA: `https://*.supabase.co/storage/v1/object/sign/…` con su `token`, sin otro puerto y sin redirecciones. Así no se convierte en un proxy abierto.
- OBLICUA sigue aplicando sus créditos, planes, topes diarios por clave y límites por minuto. El puente no agrega permisos.

**Editor:**

- Un botón **"Usar OBLICUA AI"** abajo en el centro del lienzo, con el borde del gradiente de Oblicua, abre una ventana arrastrable.
- **Conectar:** la persona pega su clave (se crea en OBLICUA → Cuenta) y se valida pidiendo el saldo. "Recordar en este dispositivo" la guarda en `localStorage`; desmarcado, dura lo que la pestaña.
- **Generar imágenes:** prompt, formato (1:1, 4:5, 16:9, 9:16), de 1 a 4 variantes y el modelo (los conectados, o el de prueba, que no es un modelo real).
- **Costo antes de gastar:** el editor estima cada pedido (`oblicua_estimar`) y lo muestra en el botón ("Generar · 14").
  - Si pasa de 50 créditos, el botón queda deshabilitado hasta marcar "Acepto gastar N créditos". Es el mismo umbral que usa OBLICUA.
  - Al generar se manda `max_creditos` igual a lo estimado y una `clave` de pedido propia, así un reintento no cobra dos veces.
- **Resultados:** se bajan como imágenes. Cada una se puede colocar en el lienzo (en el centro de la vista, con el prompt como nombre) o usar como relleno de la selección.
- **Variar:** cada capa generada guarda en su `pluginData` (`oblicua-ai`) el trabajo y el índice de donde salió. Al seleccionarla, la ventana ofrece "Variar esta imagen", que genera con `desde_trabajo`.
- En un documento de solo lectura (enlace para ver), el botón no aparece.

**Quitar fondo** quedó fuera: OBLICUA AI todavía no tiene ese motor (su "quitar fondo" es del doblaje de audio). Cuando lo agregue, entra como otra acción sobre la imagen seleccionada.

## Consecuencias

- Se puede ir de una idea a una imagen dentro del diseño sin salir del editor, con el mismo saldo y los mismos topes de la web de OBLICUA.
- **Hace falta el servidor de Oblicua Canvas corriendo** (el mismo de la colaboración) para usar OBLICUA AI. Sin él, la ventana avisa que no se pudo conectar.
- La clave pasa por el servidor de Oblicua Canvas. En producción, ese servidor tiene que ir con TLS y ser de confianza para la persona.
- Si OBLICUA AI agrega CORS en su MCP (o OAuth), el editor puede hablarle directo y el puente queda como respaldo.
- **Pendientes:**
  - probar contra la cuenta real con una clave (los tests usan un OBLICUA simulado);
  - video, audio y 3D;
  - quitar fondo cuando exista en OBLICUA;
  - subir imágenes propias para variarlas (el MCP de OBLICUA todavía no lo permite).

## Alternativas descartadas

- **Habilitar CORS en OBLICUA AI:** es el camino más directo, pero toca otro proyecto y su deploy; el equipo prefirió no hacerlo ahora.
- **Proxy de desarrollo de Vite:** sirve solo en `localhost`, no en un editor publicado.
- **Guardar la clave en el servidor:** obligaría a tener cuentas en Oblicua Canvas. La clave queda del lado de la persona.
