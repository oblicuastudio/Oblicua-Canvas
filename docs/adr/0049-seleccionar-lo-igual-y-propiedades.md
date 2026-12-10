# ADR 0049: Seleccionar lo igual, invertir la selección y copiar y pegar propiedades

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** ADR 0048 (acciones rápidas), ADR 0032 (variables y estilos), [investigación de Figma](../informes/investigacion-figma.md) §5 (P1, punto 2)

## Contexto

Figma permite editar muchas capas a la vez sin elegirlas una por una: "Seleccionar todo con el mismo relleno" (y con el mismo trazo, efecto, fuente, instancia o propiedades), "Invertir selección", y copiar el aspecto de una capa para pegarlo en otras (Ctrl/⌘+Alt+C y Ctrl/⌘+Alt+V). Oblicua Canvas no tenía ninguna de las tres.

## Decisión

**Seleccionar lo igual** (`findSimilar` en `@oblicua-canvas/core`):

- es una consulta: no cambia el documento ni pasa por el historial;
- recorre toda la página, también adentro de grupos, marcos e instancias;
- salta las capas ocultas o bloqueadas, o dentro de un contenedor oculto o bloqueado;
- la capa elegida también cuenta, si cumple. Con varias capas elegidas, sirve cualquiera de sus valores.

| Criterio           | Coinciden si…                                                               |
| ------------------ | --------------------------------------------------------------------------- |
| Mismo relleno      | Tienen el mismo estilo de relleno o, sin estilo, la misma lista de rellenos |
| Mismo trazo        | Mismo estilo de trazo (o los mismos trazos) y el mismo grosor               |
| Mismo efecto       | Mismo estilo de efecto o los mismos efectos                                 |
| Misma fuente       | Textos con la misma familia, peso, estilo y tamaño                          |
| Mismas instancias  | Instancias del mismo componente principal                                   |
| Mismas propiedades | Mismo tipo, rellenos, trazos, efectos, opacidad, modo de fusión y estilos   |

Las capas sin esa propiedad nunca coinciden: un grupo no tiene "el mismo relleno" que otro grupo.

**Invertir la selección** (`inverseSelection`, Ctrl/⌘+Mayús+A, como en Figma): elige las hermanas de las capas elegidas (del mismo contenedor) que no estaban elegidas, salteando las ocultas y las bloqueadas. Sin selección, elige todo el primer nivel de la página.

**Copiar y pegar propiedades** (`copyProperties` y el comando `pasteProperties`):

- **Se copian:** rellenos, trazos con todos sus ajustes, efectos, opacidad, modo de fusión, radios y ajustes de exportación. Si la capa de origen es un texto, también su estilo de texto. Viajan con ellas los estilos vinculados y las variables vinculadas a esas propiedades.
- **Se pegan** en cada capa solo las propiedades que su tipo admite: el estilo de texto solo llega a textos y un grupo no recibe rellenos. La forma, la posición, el tamaño y el contenido no cambian.
- Al pegar, los estilos y las variables de las propiedades pegadas se reemplazan por los del origen. Las reglas de variables del núcleo sueltan un vínculo si el valor pegado ya no coincide con su variable.
- Es **un solo paso del historial**, aunque se pegue en muchas capas.
- El portapapeles de propiedades vive en memoria, por pestaña. No pisa el portapapeles del sistema, que sigue teniendo las capas copiadas con Ctrl/⌘+C. Un aviso confirma la copia.

**Dónde se usan:** con los atajos de Figma (Ctrl/⌘+Alt+C, Ctrl/⌘+Alt+V y Ctrl/⌘+Mayús+A) y desde las acciones rápidas. "Pegar propiedades" solo aparece después de copiar.

## Consecuencias

- El menú contextual del lienzo (todavía no existe) podrá ofrecer las mismas acciones desde el registro de comandos.
- Pegar propiedades en una copia de instancia agrega esas propiedades a sus overrides, como cualquier cambio a mano.

## Pruebas

- `selection/similar.test.ts`: los seis criterios, capas ocultas y bloqueadas, adentro de grupos, estilos compartidos, invertir con y sin selección; pegar entre tipos distintos, estilo de texto entre textos, variables vinculadas y deshacer en un paso.
- `e2e/selection.spec.ts`: mismo relleno desde las acciones rápidas, invertir con el atajo, copiar y pegar opacidad con los atajos y deshacer.
