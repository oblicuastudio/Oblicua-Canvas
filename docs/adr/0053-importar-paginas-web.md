# ADR 0053: Importar páginas web

- **Estado:** Aceptada
- **Fecha:** 2026-12-10
- **Referencia:** ADR 0036 (servidor de sync), ADR 0045 (puente con OBLICUA AI), [investigación de Figma](../informes/investigacion-figma.md)

## Contexto

En Figma, pasar una página web a un diseño editable requiere un plugin pago (html.to.design). Lo probamos con la landing de OBLICUA AI: un extractor dentro de la página más un conversor dejaron una copia prácticamente idéntica, con 1.306 capas. El script corría a mano, así que la idea es que la persona pueda hacerlo desde el editor con una dirección.

El navegador no puede abrir otra página y leer su estructura: lo impiden CORS y el aislamiento entre orígenes. Hace falta un navegador del lado del servidor.

## Decisión

**El servidor** (`apps/sync-server`) suma `POST /api/web/capturar` con `{ url, width }`:

- Solo en Node. Abre la página en Chromium (`playwright-core`) con ese ancho. Espera a que cargue, la recorre para cargar lo diferido y disparar las animaciones de entrada, y frena los videos.
- Después corre el extractor (`web-extract.js`) y baja las imágenes, que devuelve en base64.
- La versión de Cloudflare no captura: responde 501. Lo mismo cuando falta Chromium o con `OBLICUA_WEB_CAPTURE=0`.
- **Seguridad (SSRF):** fuera de desarrollo, ni la página ni ninguno de sus pedidos pueden ir a la propia máquina, a redes privadas, de enlace local o reservadas. Cada pedido se revisa resolviendo el DNS. Solo se aceptan direcciones http y https, sin usuario ni clave.
- **Topes:** 2 minutos por página, 40.000 px de alto y 400 imágenes, de hasta 10 MB cada una y 60 MB en total. Se atiende una página por vez y cada una abre su propio navegador, sin cookies ni service workers.

**El extractor** recorre el DOM visible y arma un árbol en coordenadas de la página:

- **Cajas:** fondos (sólidos, degradados lineales y radiales, imágenes de CSS), radios, bordes (iguales o por lado), sombras, desenfoques y giro.
- **Textos:** una capa por línea, con su caja exacta y el interlineado de CSS. Incluye el texto con degradado (`background-clip: text`).
- **Imágenes:** también SVG, video y canvas, como imagen.
- **Vectores:** los íconos SVG, con su matriz.

Las secciones, el encabezado, el pie, los botones y los enlaces quedan como grupos con nombre: "section · título", "Enlace Empezar".

**El conversor** (`@oblicua-canvas/import-web`, sin DOM) pasa esa captura a nodos del formato:

- un marco del ancho de la página, que recorta;
- marcos con nombre para los grupos;
- rectángulos con rellenos de imagen;
- textos línea por línea;
- vectores editables con `parseSvgPath`.

Un degradado en un texto partido sigue de una línea a la otra. Los marcos girados ubican a sus hijos en coordenadas sin girar. El resultado es un `ClipboardPayload`, así que se pega con `pasteNodes`.

**El editor** agrega "Importar una página web…" en el menú Archivo y en las acciones rápidas, salvo en solo lectura:

- El diálogo pide la dirección, que completa con `https://`, o `http://` para la propia máquina. El ancho se elige con íconos: escritorio 1440, tableta 768 y celular 390.
- Las imágenes se guardan como assets.
- El marco se pega a la derecha de lo que ya hay en la página, en **un solo paso del historial**, y la vista se ajusta a él.
- Los errores del servidor se muestran tal cual: dirección inválida, red privada, la página no abrió, tardó demasiado.

## Consecuencias

- La copia es estática: posiciones absolutas, sin auto-layout ni componentes. Inferir auto-layout desde flex y grid de CSS queda para después.
- Las fuentes se usan por nombre. Si el editor no tiene la de la página, la busca en Google Fonts como con cualquier documento.
- Lo que se ve depende del momento de la captura: carruseles, videos y animaciones quedan en un cuadro.
- Para importar, el servidor necesita Chromium (`npx playwright install chromium`). La imagen Docker actual (Alpine) no lo trae, así que ahí responde 501 hasta que se haga una imagen con navegador.
- Las páginas que piden sesión se ven como las ve alguien sin sesión.
