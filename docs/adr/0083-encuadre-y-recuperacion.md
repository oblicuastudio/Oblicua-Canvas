# ADR 0083: Encuadre al abrir y recuperarse de fallas

- **Estado:** Aceptada
- **Fecha:** 2026-12-19

## Contexto

El usuario avisó que Canvas "ya ni anda". En el sitio publicado, crear un diseño desde las tarjetas del Inicio abría el editor al 1 % de zoom: el marco quedaba como un punto y parecía vacío. Pasaba siempre que el motor ya estaba cargado (por las miniaturas del Inicio), porque el marco se encuadraba un cuadro antes de que el lienzo midiera su tamaño. Las pruebas abrían el editor con el motor frío y no lo veían.

Al revisar aparecieron otros dos problemas: una pestaña abierta durante una publicación no encuentra los archivos que se cargan después, y cualquier error al dibujar la interfaz dejaba la pantalla en blanco.

## Decisión

- **Encuadrar sin tamaño espera la medida:** "Ver todo" con el lienzo sin medir queda pendiente y se hace apenas se conoce su tamaño.
- **Ventanas angostas:** si entre los paneles quedan menos de 240 px, se encuadra en el lienzo entero.
- **Versión nueva:** cuando falla la carga de una parte (`vite:preloadError`), se compara el archivo principal con el publicado. Si cambió, se guarda y se recarga. Si es el mismo (un corte de red), no se toca nada.
- **Recargar o cerrar enseguida no pierde lo último:** el autoguardado espera 250 ms y, si la página se iba en ese rato, el navegador cortaba la escritura en IndexedDB. Al salir, lo pendiente se anota en `localStorage`, que es inmediato, y se suma al volver a abrir.
- **Errores de la interfaz:** en lugar de una pantalla en blanco, un aviso con Recargar e Ir al inicio. El trabajo ya está guardado en el dispositivo.
- **Pruebas:** `e2e/recovery.spec.ts` crea cada formato con el motor ya cargado, como una persona, y mira el zoom. `e2e/journey.spec.ts` recorre crear, dibujar, volver, reabrir y recargar (con cuenta y sin ella), las 12 plantillas, la Pizarra y A medida.

## Actualización (2026-12-20): la miniatura al volver enseguida

Si se volvía al Inicio antes de que cargara el motor del lienzo (en compus lentas, unos segundos), el archivo quedaba sin miniatura hasta volver a abrirlo. Ahora volver no espera al motor: la miniatura se dibuja aparte con el mismo motor que dibuja las de las plantillas (`drawDocumentThumbnail`), y la tarjeta se actualiza sola cuando se guarda (`onThumbnailSaved`). La prueba demora el motor a propósito.
