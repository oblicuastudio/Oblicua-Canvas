# ADR 0027: Cierre de la Fase 1: rendimiento, auditorías, formato estable y spike de escritorio

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.5, §5 y §9 (H10); amplía ADR 0020 y 0026

## Contexto

H10 cierra la Fase 1. Tiene que dejar en verde los presupuestos de §5 en la máquina de referencia, auditar la accesibilidad y los idiomas de todo lo nuevo, estabilizar el formato, probar el editor como app de escritorio y marcar la versión `v0.1.0`.

El equipo decidió:

- el spike de Tauri, solo en Windows;
- el tag `v0.1.0`, solo en local, hasta definir la licencia y si el repositorio es público;
- sin push, porque todavía no hay remoto.

## Decisión

**Rendimiento: pasos 3 y 4 de la estrategia de §4.5.** Los pasos 1 (descarte por vista) y 2 (cuadros bajo demanda) estaban desde H3. Al empezar H10, desplazar o hacer zoom con todo el documento a la vista daba unos 43 fps.

- **Caché de `Picture` de la página.** Cuando el documento lleva 200 ms sin cambios, la página se graba una vez como `SkPicture`, con un margen alrededor del contenido. En cada cuadro de desplazamiento o zoom, Skia la reproduce con una sola llamada, sin recorrer los nodos desde JS.
  - Mientras se edita se dibuja directo, como antes: la grabación se descarta con cada cambio y se rehace al calmarse.
  - La rasterización (exportar, snapshots) siempre dibuja directo, así el resultado no depende de la caché.
- **Nivel de detalle.** Con el zoom por debajo de 0,3 se usa una segunda grabación, en la que el texto que quedaría más chico que 5 px se dibuja como una barra por línea, como en Figma. Rasterizar miles de letras de 3 px en cada cuadro era lo más caro de alejarse. Esa grabación se arma la primera vez que hace falta, fuera del cuadro.
- **Tiles rasterizados** (paso 5): no hicieron falta.

**Resultados en la máquina de referencia** (Ryzen 7 5700G, Radeon integrada y 16 GB, con Chromium en ventana; `tools/bench/fps-base.json`):

| Presupuesto (§5)                         | Medido                                                                                                    |     |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------- | --- |
| Pan y zoom con 10.000 nodos ≥ 60 fps     | 59,8 fps en los tres recorridos (el tope de una pantalla de 60 Hz); intervalo p95 de 16,8 a 17 ms         | ✓   |
| Abrir un documento de 10.000 nodos < 2 s | Importar el `.ocanvas.json`: 1,9 s. Volver a abrirlo del dispositivo: 1,6 s (con la espera de Playwright) | ✓   |
| Memoria con 10.000 nodos < 500 MB        | 161 MiB (heap de JS 33 MiB y WASM de CanvasKit 128 MiB)                                                   | ✓   |
| Primera carga ≤ 4 MiB con brotli         | 3,5 MiB                                                                                                   | ✓   |

El intervalo entre cuadros no puede bajar de los 16,7 ms de la pantalla: 16,8 ms de p95 es el ruido del vsync. Con 60 Hz, 59,8 fps es el máximo.

**Abrir un archivo más rápido.** `openDocument` de `@oblicua-canvas/sync` acepta un archivo (`file`). Lo importa como documento nuevo del dispositivo y abre la sesión con el archivo ya validado, sin repararlo ni volver a leerlo de Loro. Ahorra unos 0,6 s con 10.000 nodos.

Escribir menos propiedades en Loro (solo las que no tienen su valor por defecto) bajaría otro segundo, pero cambia lo que ven las otras personas al reconciliar. Queda para cuando se trabaje la colaboración (Fase 3).

**Auditorías.**

- Con axe no hay violaciones graves ni críticas en:
  - el panel de texto;
  - el selector de fuentes abierto;
  - la edición de texto (el campo con nombre que recibe el teclado);
  - el menú Archivo con Recientes;
  - la sección Exportar.
- Recorridos solo con teclado: el menú Archivo, Recientes (con la flecha a la derecha) y exportar.
- Idiomas: en inglés y en portugués, ningún texto visible de los paneles, del panel de texto ni del menú Archivo queda en español. Los catálogos están completos (0 textos sin traducir).
- Firefox sigue sin correr axe por el error del navegador documentado en el ADR 0022.

**Formato 1.0 estable.** Desde `v0.1.0`, todo cambio incompatible sube la versión mayor y trae su migración. Los campos opcionales nuevos suben la menor. La especificación deja el "alfa". Publicarla queda para cuando se decida la licencia.

**Archivo de demostración.** Está en `packages/format/fixtures/demo.ocanvas.json`, con dos páginas:

- una portada con marca en gradiente, texto con tramos, estrella, hexágono, rectángulo rotado, onda vectorial, línea punteada, fusión y guías;
- tres tarjetas.

Se genera desde un test del formato, así siempre es válido. Se abre desde el menú Archivo, en "Abrir la demostración".

**Spike de Tauri en Windows:** ver el [informe](../informes/spike-tauri.md). Da 59,8 fps con menos CPU que Chrome, el lienzo queda listo en 1,6 s y el ejecutable pesa 6,6 MB.

## Consecuencias

- La primera vez que se desplaza o se hace zoom después de editar, hay un cuadro más lento: el que graba la página (en segundo plano, a los 200 ms de quietud).
- Con zoom muy alejado, el texto chico se ve como barras (como Figma). Al acercarse se ve el texto real.
- Quedan pendientes:
  - el spike en macOS y Linux;
  - publicar la especificación y el tag;
  - hacer push, cuando haya un remoto.
