# ADR 0069: Listas en el texto

- **Estado:** Aceptada
- **Fecha:** 2026-12-13

## Contexto

Las listas (con viñetas y numeradas, con sangría) eran lo último de P1 del [informe de Figma](../informes/investigacion-figma.md). El [ADR 0061](0061-hipervinculos-en-el-texto.md) dejó el plan: claves de tramo leídas en el primer carácter de cada párrafo y un párrafo de SkParagraph por ítem, para que la sangría francesa y el cursor funcionen.

## Decisión

**Formato 1.12** (solo agrega): `list` (`none`, `bullet` u `ordered`) e `indent` (0 a 5) en el estilo del texto (por defecto, sin lista y sin sangría) y como claves opcionales de los tramos.

- La lista y la sangría son **del párrafo**: vale lo de su primer carácter. Un párrafo vacío al final (después de un Enter) toma lo del salto de línea que lo empieza; así, Enter en un ítem deja otro ítem sin trabajo extra.
- `setParagraphList` pone o saca una lista y sube o baja la sangría de los párrafos tocados; la escribe en todos los caracteres del párrafo (con su salto de línea), así sigue al editar.

**Motor de texto:** un texto se arma en **bloques**. Los párrafos comunes van juntos en un bloque (como antes: sin listas, nada cambia); cada ítem de lista, o párrafo con sangría, va en su propio párrafo de SkParagraph, corrido por su sangría (1,5 veces el tamaño de letra por nivel, con un mínimo de 16 px). Así las líneas que siguen quedan alineadas con la primera (sangría francesa).

- La viñeta o el número se arma aparte, con el estilo y el relleno del primer carácter del ítem, y va a la izquierda de su primera línea, en su línea de base.
- Viñetas por nivel: •, – y • otra vez. Son caracteres que traen casi todas las fuentes; los círculos huecos y los cuadrados de otros editores dependen de una fuente de símbolos de reemplazo que no se dibujaba bien en el lienzo.
- Numeración por nivel: 1, 2, 3 · a, b, c · i, ii, iii. Sigue mientras haya ítems del mismo tipo en ese nivel; un párrafo sin lista la corta y un nivel más afuera reinicia los de adentro.
- La geometría de edición (cursor, selección, punto → carácter, arriba y abajo) recorre los bloques. Medir, la caja de lo que dibuja un texto, el render y las exportaciones a SVG y PDF usan los mismos bloques; las exportaciones suman las viñetas y los números.

**En el editor, como en Figma:**

- Escribir **"- "**, _*"* "_* o **"1. "** al principio de un párrafo empieza una lista (esos caracteres se borran).
- **Ctrl/⌘+Mayús+8** viñetas y **Ctrl/⌘+Mayús+7** numerada (si todos los párrafos tocados ya la tienen, se saca).
- **Enter** en un ítem sigue la lista; en un ítem vacío sube un nivel o, en el primero, sale de la lista.
- **Tab** y **Mayús+Tab** en una lista cambian el nivel (fuera de una lista, Tab sigue escribiendo una tabulación).
- **Backspace** al principio de un ítem le saca la lista y deja el texto.
- En el panel de texto, una fila con **Sin lista · Viñetas · Numerada** a la vista y **Menos sangría** y **Más sangría**.

## Consecuencias

- No hay espacio extra entre párrafos ni viñetas propias (otro carácter o imagen).
- Con alineación centrada o a la derecha, la viñeta acompaña a la primera línea del ítem.
- Las exportaciones a código escriben el texto sin viñetas.
- Con esto queda completo P1 del informe de Figma.
