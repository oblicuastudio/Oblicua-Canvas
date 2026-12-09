# ADR 0028: Imágenes, assets y efectos (formato 1.1)

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2, §4.5 y §9 (H11); amplía ADR 0018, 0020 y 0026

## Contexto

H11 abre la Fase 2. Hacen falta imágenes como relleno y los cuatro efectos de Figma: sombra exterior, sombra interior, desenfoque de capa y desenfoque de fondo. Las imágenes tienen que viajar con el documento sin repetirse y abrirse igual en el `.ocanvas` (ZIP), en el `.ocanvas.json` y en el dispositivo.

Desde H10 el formato es estable: lo nuevo tiene que entrar como agregado compatible.

## Decisión

**Formato 1.1 (versión menor):**

- Pintura `image`:
  - `asset`: el SHA-256 de los bytes, en hexadecimal;
  - `imageSize`: alcanza para ubicar la imagen sin decodificarla;
  - `scaleMode`: `fill`, `fit`, `crop` o `tile`;
  - `transform`: se usa con `crop`;
  - `scale`: se usa con `tile`;
  - `filters`: exposición, contraste y saturación, de -1 a 1.
- `effects` en todos los nodos de escena. Los valores por defecto son los de Figma: sombra negra al 25 %, 4 px abajo y desenfoque 4.
- `assets` opcional en la raíz del `.ocanvas.json`, con el tipo y los bytes en base64. En el ZIP los assets siguen en `assets/<sha256>.<ext>`, como preveía el contenedor desde H9.
- La migración 1.0 → 1.1 solo cambia la versión.
- El JSON Schema se publica por versión: `ocanvas-1.0.schema.json` queda como estaba y se suma `ocanvas-1.1.schema.json`.

**Assets en el editor:**

- El almacén guarda los bytes por su hash, en memoria y en una base IndexedDB aparte (`oblicua-canvas-assets`). Así no pasan por Loro: el CRDT solo lleva la clave.
- Una misma imagen pegada en varios documentos se guarda una sola vez.
- Al guardar, se juntan las imágenes que usa el documento y van al ZIP o al JSON.
- Al abrir, los assets del archivo se copian al almacén y el documento queda sin ellos.

**Render (CanvasKit):**

- `ImageLibrary` guarda las imágenes decodificadas por clave y avisa cuando llegan, como `FontLibrary`. La escena rehace solo los nodos que usan esas imágenes (`Scene.refreshImages`).
- Mientras una imagen no llegó, su lugar se ve gris tenue.
- **Imágenes:** un shader de la imagen con la matriz del modo de escala:
  - con mosaico, el borde se repite (`Repeat`);
  - en los otros modos, lo que queda fuera de la imagen es transparente (`Decal`);
  - los ajustes son una matriz de color: saturación con los pesos de Rec. 709, exposición ×2^e y contraste alrededor del gris medio.
- **Sombras exteriores y desenfoque de capa:** son el filtro de imagen de la capa del nodo, así abarcan rellenos, hijos y trazos.
  - Las sombras se arman con `DropShadowOnly`, con `Dilate` o `Erode` para el `spread`, y se combinan con `Blend` debajo del contenido.
  - El desenfoque va encima de todo.
  - Un nodo con estos efectos siempre dibuja en una capa.
- **Sombra interior:** lo que queda fuera de la forma (un rectángulo grande menos la forma, con PathOps), corrido y desenfocado con un `MaskFilter`. Se dibuja recortada a la forma, sobre los rellenos y debajo de los hijos. El `spread` suma un trazo del borde hacia adentro.
- **Desenfoque de fondo:** una capa con `backdrop` de desenfoque, recortada a la forma y dibujada antes que el nodo.
- La caja de cada nodo crece con sus sombras y su desenfoque, a tres sigmas. Lo usan el descarte por vista, la exportación y la miniatura.
- El radio de Figma equivale a dos sigmas.

**Exportación:**

- **PNG:** es el mismo render.
- **SVG:**
  - la imagen va como `<pattern>` con `<image>` en base64;
  - con `fit` y `crop`, la celda del patrón es enorme, así la imagen no se repite;
  - los ajustes van como `feColorMatrix`;
  - las sombras y el desenfoque van como `<filter>`: `feMorphology`, `feOffset`, `feGaussianBlur`, `feFlood` y `feComposite`, y las sombras interiores con el alfa invertido;
  - el desenfoque de fondo no tiene equivalente en SVG y se omite (como en Figma).

**Interacción (como Figma):**

- Pegar imágenes o soltarlas sobre el editor crea un rectángulo con la imagen, a su tamaño natural.
  - Si un lado pasa de 4096 px, se achica.
  - Varias imágenes quedan en fila, centradas donde se soltaron o en la vista.
  - La capa se llama como el archivo.
- Archivo → "Colocar una imagen…" (Ctrl/⌘+Mayús+K) abre el selector.
- En el panel:
  - "Imagen" es otro tipo de pintura: elegirlo abre el selector;
  - el editor de la pintura tiene modo, cambiar la imagen, escala del mosaico y ajustes;
  - la sección Efectos agrega una sombra exterior, cambia el tipo, edita desplazamiento, desenfoque, propagación y color, y oculta o quita cada efecto.

## Consecuencias

- Los documentos 1.0 se abren sin cambios. Un lector 1.0 abre un 1.1 con el aviso `newer-version` y conserva los campos que no conoce.
- Las imágenes ocupan espacio en el dispositivo aparte del documento. Borrar un documento no borra sus imágenes, porque otros pueden usarlas. Limpiar los assets que nadie usa queda para cuando haya bibliotecas compartidas (H29).
- La colaboración (Fase 3) tendrá que mandar los assets que falten a los demás. El documento solo lleva las claves.
- Quedan pendientes:
  - sombras interiores y desenfoque de fondo en textos (hoy se dibujan en las demás formas);
  - recortar la imagen con manijas sobre el lienzo (hoy el modo `crop` usa la transformación guardada);
  - el modo de fusión propio de cada sombra.
