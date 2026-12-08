# ADR 0032: Variables y estilos locales (formato 1.5)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2 y §9 (H15); amplía ADR 0030 y 0031

## Contexto

H15 trae dos cosas de Figma:

- **Variables:** colecciones con modos (claro y oscuro), variables de color, número, texto y booleanas, y alias.
- **Estilos locales:** de color, de texto y de efectos.

Las dos sirven para armar sistemas de diseño y para exportar tokens de diseño más adelante (H23).

## Decisión

**Formato 1.5 (versión menor):**

- La raíz del documento guarda las colecciones, las variables y los estilos.
- Cada nodo puede tener:
  - `boundVariables`: qué variable controla cada propiedad;
  - `styleIds`: qué estilos tiene aplicados;
  - `variableModes`: qué modo usa cada colección, para el nodo y todo lo que tiene adentro. Las páginas también lo pueden tener.

**Los valores se guardan resueltos**, como las instancias en H13. Lo que controla una variable o un estilo se escribe también en la propiedad común del nodo. Así el render, el hit-testing, la exportación y cualquier lector del formato no necesitan saber de variables. El núcleo los mantiene al día con `applyTokenRules`, que corre después de cada comando y de actualizar las instancias.

1. **Lo cambiado a mano se desvincula.** Si un parche del propio comando deja una propiedad distinta de lo que da su variable o su estilo, el vínculo se borra, como en Figma. Los parches automáticos, como la actualización de instancias o la propia resolución, no desvinculan nada.
2. **Se vuelve a resolver donde puede haber cambiado algo:**
   - todo el documento, si cambian las variables, las colecciones o los estilos;
   - el subárbol, si cambia el modo de un nodo o si un nodo se mueve a otro contenedor;
   - el nodo, si cambian sus vínculos o si se crea.

   El estilo se aplica primero y la variable después: la variable gana.

**Detalles de la resolución:**

- Para cada colección vale el modo del contenedor más cercano que lo elige; si ninguno lo hace, el modo por defecto.
- Los alias se siguen hasta 16 saltos. Crear un ciclo es un error.
- Un valor de color solo se aplica a una pintura sólida. Si el tipo del valor no coincide con el de la propiedad, la propiedad no se toca.
- Borrar una variable o un estilo deja los últimos valores en los nodos y suelta los vínculos.

**Ids.** Las variables, colecciones, modos y estilos no son nodos. Toman ids del mismo generador de la sesión (`Transaction.newId`), así no chocan entre personas cuando haya colaboración.

**Interfaz** (armada con un subagente):

- el diálogo "Variables locales": colecciones, modos en columnas y variables en filas, con valores y alias;
- vincular pinturas, opacidad y radio a variables;
- elegir el modo por colección en marcos y páginas;
- estilos en las secciones de relleno, trazo, efectos y texto;
- la lista de estilos locales cuando no hay nada elegido.

## Consecuencias

- Con muchos nodos vinculados, cambiar una variable recorre todo el documento. Un índice de vínculos queda para el cierre de la Fase 2 (H18), si las mediciones lo piden.
- Las instancias heredan los vínculos de su componente y se resuelven con el modo de su propio contexto. Una misma instancia se ve en claro o en oscuro según el marco donde está.
- Quedan pendientes:
  - vincular el resto de las propiedades numéricas, como gap y padding, cuando exista el auto-layout (H16);
  - el alcance de cada variable: en qué propiedades se ofrece;
  - las variables de bibliotecas compartidas (H29);
  - exportar las variables como tokens de diseño (H23).
