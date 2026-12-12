# ADR 0061: Hipervínculos en el texto

- **Estado:** Aceptada
- **Fecha:** 2026-12-11

## Contexto

"Listas e hipervínculos en el texto" es la última función P1 del [informe de Figma](../informes/investigacion-figma.md). Los vínculos entran sin tocar cómo se arma el párrafo. Las listas necesitan sangría por párrafo, y el motor de texto hoy arma un solo párrafo de CanvasKit por capa. Por eso van en hitos separados, este primero.

## Decisión

- **Formato 1.11:** `link` opcional en el estilo del texto (todo el texto) y en los tramos (`TextStyleOverride`), hasta 2048 caracteres. Vacío o ausente: sin vínculo. Un `link: ""` en un tramo quita, en esa parte, el vínculo del texto entero.
- **Núcleo:** `link` es una clave más de los tramos (`OVERRIDE_KEYS`). Escribir, borrar, copiar y dar estilo lo conservan como cualquier estilo. Un vínculo vacío no se guarda en el estilo del texto.
- **En el editor, como en Figma:**
  - El panel de texto tiene el campo **Vínculo**. Mientras se edita, el vínculo va a lo seleccionado; si no, a todo el texto.
  - Ctrl/⌘+K, editando, enfoca ese campo.
  - Un vínculo nuevo subraya el texto; quitarlo (campo vacío) deja el estilo como está.
  - "oblicua.app" se completa como `https://oblicua.app` y un mail, como `mailto:`.
- **Prototipo:** en la vista previa, un clic en un texto con vínculo (y sin interacción propia) lo abre en otra pestaña. Solo se abren direcciones `http(s)`, `mailto` y `tel`.
- **Exportaciones:** HTML y React envuelven el tramo en `<a href>`. Las direcciones con otro esquema (como `javascript:`) quedan en `#`.

## Consecuencias

- En la vista previa, el clic abre el primer vínculo del texto, aunque tenga varios: la zona que se toca es la caja de la capa, no cada tramo.
- Flutter, Roblox y Unity todavía no exportan los vínculos.
- **Listas** (con viñetas y numeradas, con sangría) quedan para un hito propio. Plan: `list` e `indent` como claves de los tramos, leídas en el primer carácter de cada párrafo, y un párrafo de CanvasKit por línea de lista con su sangría, para que la sangría francesa y el cursor funcionen.
