# ADR 0042: Prototipado: interacciones, transiciones y vista previa (formato 1.10)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §9 (H25)

## Contexto

H25 cierra la Fase 3 con el prototipado de Figma: enlazar pantallas con interacciones y transiciones, y probarlas en una vista previa. Hacía falta decidir:

- cómo se guardan las interacciones en el formato;
- qué disparadores, acciones y transiciones entran primero;
- cómo se dibuja la vista previa sin un segundo motor.

## Decisión

**Formato 1.10** (agregados opcionales):

- **`interactions`** en las capas: cada una con su disparador y su acción.
  - Disparadores: `click`, `hover` y `after-delay` (con `delay`).
  - Acciones: `navigate` (a un marco de primer nivel, con `transition`), `back` y `open-url`.
- **Transiciones:** `instant`, `dissolve`, `slide-in` y `push`, con `direction`, `duration` y `easing`.
- **`prototypeStart`** en la página: el marco donde empieza.

**Panel** (sección Prototipo, como la pestaña Prototype de Figma):

- Agregar y quitar interacciones, y elegir disparador, acción, destino, transición y duración.
- Los destinos son los marcos de primer nivel de la página, menos el que contiene a la capa.
- En un marco de primer nivel, "Empezar el prototipo aquí".

**Vista previa** (Presentar, en la barra superior):

- Arranca en el marco de inicio, o en el elegido (o el que lo contiene), o en el primero.
- **Cada marco se dibuja con el mismo motor que el lienzo** (`exportNodes` a PNG 2×) y se guarda mientras dura la vista previa: lo que se ve es lo que se diseñó, sin un segundo render.
- Las capas con interacciones son botones encima de la imagen, en su lugar.
  - Un clic o pasar el puntero ejecutan su acción.
  - Las esperas corren al llegar al marco.
- **Las transiciones** son animaciones del navegador (Web Animations). Con "reducir el movimiento" activado van instantáneas.
- Volver usa el historial de marcos visitados. Los enlaces se abren en otra pestaña (`noopener`). Esc cierra.

## Consecuencias

- Se puede probar un flujo de pantallas sin salir del editor, y el prototipo viaja con el documento (dispositivo, pestañas, servidor y `.ocanvas`).
- La vista previa es una imagen por marco:
  - no hay desplazamiento dentro de un marco;
  - no hay estados de componentes interactivos ni "smart animate".

  Quedan para una versión siguiente, junto con las flechas de conexión sobre el lienzo.
- Las interacciones se exportan solo en el formato. Los generadores de código (H23 y H24) todavía no las traducen.

## Alternativas descartadas

- **Dibujar la vista previa en vivo con CanvasKit:** otro contexto WebGL y otra escena para algo que se mira y no se edita. La imagen por marco es más simple y ya es fiel.
- **Guardar el prototipo aparte del documento:** se perdería al copiar o guardar el archivo, y no viajaría con la colaboración.
