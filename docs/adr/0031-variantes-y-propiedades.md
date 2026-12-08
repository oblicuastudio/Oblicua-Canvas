# ADR 0031: Variantes y propiedades de componente (formato 1.4)

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2 y §9 (H14); amplía ADR 0030

## Contexto

H14 completa los componentes de Figma con:

- **variantes:** un conjunto de componentes con propiedades como "Tamaño" o "Estado";
- **propiedades de componente:** booleanas para mostrar u ocultar capas, de texto, y de intercambio de instancias anidadas.

## Decisión

**Formato 1.4 (versión menor):**

- Nodo `componentSet`: un marco cuyos hijos son las variantes.
- `propertyDefinitions` en componentes y conjuntos: `boolean`, `text` o `instance-swap`, cada una con su valor por defecto.
- `propertyRefs` en cualquier capa: qué propiedad controla su `visible`, `characters` o `componentId`.
- `propertyValues` en las instancias.
- **Las propiedades de variante salen de los nombres de las variantes**, como en Figma: `"Tamaño=Grande, Estado=Activo"`. No hay una lista aparte que pueda quedar desfasada de los nombres. Renombrar una variante cambia sus valores.

**Núcleo:**

- **Cambiar de variante** (`setInstanceProperty` con una propiedad de variante) busca la variante que coincide con los valores. Si la combinación no existe, toma la que más coincide, como Figma. Después intercambia el componente con `swapKeepingOverrides`:
  - la instancia conserva su id, su lugar y los overrides de su raíz;
  - los cambios propios de cada capa se guardan por ruta de nombres y se vuelven a aplicar en las capas que se llaman igual en la variante nueva.

  El "Intercambiar" de H13 también hace esto ahora.
- **Valores de las propiedades** (`applyPropertyValues`) se aplican al actualizar una instancia y al cambiar un valor:
  - lo que tiene la instancia en `propertyValues` o, si no, el valor por defecto;
  - van a las capas vinculadas: visibilidad, texto o componente de la instancia anidada.

  No cuentan como overrides: lo que maneja una propiedad no se marca.
- **Instancias anidadas intercambiadas:** guardan `componentId` como override y se actualizan desde su componente nuevo, como una instancia de primer nivel. Volver al componente original quita el override.
- **Comandos:**
  - `combineAsVariants`: conjunto con margen de 20 px y borde violeta punteado, como Figma. Las variantes sin valores en el nombre toman "Propiedad 1=…", y las propiedades de los componentes pasan al conjunto.
  - `addVariant`: copia la última variante debajo, con otro valor.
  - `setComponentProperty`: agregar, cambiar, renombrar (los vínculos siguen al nombre nuevo) o borrar (los vínculos se sueltan).
  - `bindComponentProperty`: vincula o desvincula capas.
  - `setInstanceProperty`: cambia una propiedad de la instancia.
- **Panel:** permite combinar como variantes, agregar variantes y editar las propiedades del componente o del conjunto. También vincula capas a una propiedad y cambia los valores de cada instancia (variante, booleanas, texto, intercambio).

## Consecuencias

- Los archivos 1.3 se abren igual. Un lector que no conoce las propiedades ve las capas con los valores que quedaron guardados.
- Pendientes:
  - **Propiedades expuestas de instancias anidadas:** las "nested instance properties" de Figma.
  - **Instancia preferida:** limitar las opciones de una propiedad de intercambio.
  - **Combinación inexistente:** avisar al elegir una combinación de variantes que no existe. Hoy se toma la más parecida, sin aviso.
