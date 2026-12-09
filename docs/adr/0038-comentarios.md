# ADR 0038: Comentarios anclados, con hilos (formato 1.8)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §9 (H21); sigue a los ADR 0036 y 0037

## Contexto

H21 suma los comentarios de Figma: hilos anclados a un punto o a una capa, con respuestas, que se resuelven. Hacía falta decidir:

- dónde se guardan, para que viajen con el documento (dispositivo, pestañas, servidor) sin mezclarse con el diseño ni con el historial de deshacer;
- si van en el archivo `.ocanvas`;
- cómo se anclan, para que sigan a la capa cuando se mueve;
- quién puede comentar sin cuentas;
- cómo se ven en el editor.

## Decisión

**En el mismo documento Loro, en un mapa propio** (`comments`, en `@oblicua-canvas/sync`):

- Cada hilo es un mapa con sus campos y un mapa `messages` (id → mensaje).
- **Dos respuestas a la vez no chocan:** cada una es su propia clave. Se ordenan por fecha.
- **Resolver** es una clave del hilo, y **borrar el primer mensaje borra el hilo** (como en Figma).
- **No pasan por el núcleo:** no son nodos ni comandos, así que no entran al historial de deshacer (como en Figma) y el adaptador de Loro, que solo mira el árbol `nodes`, no los ve.
- **Viajan por el mismo camino que el diseño:** guardado en el dispositivo, sincronización entre pestañas y sala del servidor, sin código nuevo. Las notas de H19 proponían justamente un contenedor de Loro propio y no una lista en la raíz, donde gana la última lista entera.
- **Lo ajeno se valida** con el esquema del formato: un hilo mal formado se descarta.
- `CommentStore` (`create`, `reply`, `edit`, `deleteMessage`, `setResolved`, `deleteThread`, `subscribe`) es la única forma de escribirlos.

**Formato 1.8: `comments` en la raíz del archivo**, al lado de `document`:

- Cada hilo tiene `page`, `position` (lugar en la página), y opcionalmente `node` con `offset` (lugar en el espacio propio del nodo), `resolved` y `messages`.
- Cada mensaje tiene `author`, `body` (de 1 a 10.000 caracteres), `createdAt` y, si se editó, `editedAt`, en ISO 8601.
- Guardar un `.ocanvas` los incluye y abrirlo los recupera: si no, guardar en un archivo perdería datos. No se dibujan ni se exportan como imagen, SVG o PDF.
- Es un agregado opcional: la migración desde 1.7 solo cambia `formatVersion`.

**Anclaje (como en Figma):**

- Un comentario nuevo se ancla a la capa de arriba de todo de la página en ese punto (la primera visible cuya caja lo contiene).
- Se guarda el lugar en el espacio propio de esa capa: el marcador se mueve, gira y escala con ella.
- Si la capa se borra, el hilo queda donde se creó (`position`).

**Quién comenta:**

- **El autor es el nombre de la presencia** (H20): el que cada persona eligió, recordado en el dispositivo.
- **Solo quien escribió el primer mensaje** borra el hilo, y cada persona solo borra sus respuestas. Cualquiera que pueda editar resuelve.
- **Con un enlace para ver no se comenta:** el servidor rechaza cualquier cambio al documento de un token de lectura, y los comentarios son parte del documento. Quien solo ve los lee y la interfaz lo explica. Figma deja comentar a quien solo ve; acá queda pendiente un permiso "puede comentar" (ver Consecuencias).

**Interfaz (como en Figma):**

- **Herramienta Comentar (C):**
  - muestra los marcadores de los hilos de la página (los resueltos, solo con "Mostrar resueltos");
  - un clic en el lienzo abre un comentario nuevo; con un hilo abierto, el primer clic solo lo cierra;
  - Esc cierra lo abierto y, sin nada abierto, vuelve a Mover;
  - la rueda, el botón del medio y espacio siguen moviendo la vista.
- **Un hilo abierto** muestra los mensajes (autor, hace cuánto, texto), Resolver, Eliminar y Responder. Enter publica y Mayús+Enter salta de línea.
- **El panel derecho** pasa a ser la lista de comentarios del documento, con los de la página actual primero. Un clic va al hilo: cambia de página, centra la vista y lo abre.
- **Lo que está encima del lienzo** (comentarios, seguir a alguien) se marca con `data-canvas-ui`, y el lienzo no atiende el puntero que empieza ahí, salvo para desplazar. Sin esto, el lienzo capturaba el puntero y los clics en esos controles no llegaban.

**Pruebas:**

- Unitarias del formato (hilos válidos e inválidos) y del almacén:
  - abrir, responder, editar, resolver y borrar;
  - aviso con cada cambio;
  - respuestas a la vez desde dos copias;
  - ida y vuelta por el archivo;
  - descartar hilos mal formados;
  - solo lectura;
  - guardado en el dispositivo.
- E2E en los tres motores:
  - comentar, responder y resolver;
  - el marcador que sigue a la capa;
  - ir desde el panel, borrar y recargar;
  - guardar y abrir el `.ocanvas`;
  - entre dos equipos y con un enlace para ver;
  - axe.

## Consecuencias

- Los comentarios se suman al documento sin tocar el núcleo ni el adaptador de Loro, y llegan a todos los lugares donde ya llega el documento.
- **Quien solo ve no puede comentar.** Para permitirlo, el servidor tendría que verificar que un cambio solo toca el mapa `comments` (decodificando el cambio de Loro), o los comentarios tendrían que ir en una sala aparte con su propio permiso. Queda para cuando haya cuentas.
- **El autor es un nombre, no una identidad:** quien elija el mismo nombre puede borrar mensajes ajenos. Con cuentas, el autor va a ser la cuenta.
- **No hay menciones (@) ni notificaciones:** necesitan cuentas.

## Alternativas descartadas

- **Comentarios como nodos del documento:** se dibujarían, se exportarían y entrarían al historial de deshacer.
- **Una lista en la raíz del documento:** con dos personas a la vez, ganaría la última lista entera.
- **Un documento Loro aparte para los comentarios:** resolvería el permiso de quien solo ve, pero duplica el guardado, la sincronización entre pestañas y la sala, y complica abrir y guardar el archivo.
- **No guardarlos en el `.ocanvas`:** guardar en un archivo perdería los comentarios.
