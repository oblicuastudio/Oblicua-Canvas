# ADR 0063: Notas adhesivas

- **Estado:** Aceptada
- **Fecha:** 2026-12-12

## Contexto

Las notas adhesivas son la pieza básica de una pizarra (hito W2 del [plan de la Pizarra](../informes/plan-pizarra.md)). El equipo aprobó el formato 1.12 con un tipo de capa propio para ellas el 2026-12-12.

## Decisión

**Formato 1.12:** nodo `sticky`, con las propiedades comunes de escena, `size`, rellenos y trazos, y además:

- `color`: uno de siete, `yellow`, `pink`, `green`, `blue`, `violet`, `orange` o `gray`;
- `author`: el nombre de quien la hizo.

Sus hijos son **dos textos que maneja el editor**: el primero es lo escrito y el segundo, el autor (bloqueado). Así una nota reusa todo lo que ya existe del texto (escribir en el lienzo, fuentes, estilos, vínculos, medir) sin tocar el motor de texto. Una nota solo acepta textos como hijos; un marco puede contener notas.

**Núcleo:**

- `createSticky` crea la nota con sus dos textos. El texto es de 22 px semibold y el autor, de 12 px. Lleva una sombra suave.
- `setStickyColor` cambia el color y el relleno en un paso.
- `fitStickies` acomoda las notas tocadas en cada cambio:
  - lo escrito arriba, con margen y del ancho de la nota;
  - el autor abajo;
  - la nota tan alta como haga falta, nunca menos que cuadrada.

  Corre antes de medir los textos (los anchos) y después (las alturas), y también al reacomodar un documento al abrirlo.

**En el editor, como en FigJam:**

- La herramienta **Nota adhesiva** (S) está en el modo Pizarra. Un clic crea una nota de 240 × 240 centrada en el puntero, firmada con el nombre de la cuenta (o el de la colaboración), y ya se escribe.
- **Ctrl/⌘+Enter**, mientras se escribe, crea otra nota igual al lado, lista para escribir.
- **Doble clic** sobre una nota (o Enter con la nota elegida) escribe en ella.
- Al terminar de escribir queda elegida la nota, no su texto. El texto de una nota no se borra aunque quede vacío.
- Sobre las notas elegidas aparece una **barra contextual** oscura con los siete colores a la vista. Va arriba de las notas, o abajo si la taparía la barra flotante.

## Consecuencias

- La barra contextual por ahora solo tiene colores. El tamaño de letra, la negrita y la alineación siguen en el panel de Propiedades, que en la Pizarra todavía se muestra.
- No hay notas anchas como las de FigJam (se puede ensanchar a mano y la nota se acomoda).
- El autor se escribe al crear la nota; si la persona cambia de nombre, sus notas viejas conservan el anterior.
- Las exportaciones a código tratan la nota como una caja con sus dos textos.
