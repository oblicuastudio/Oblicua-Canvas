# ADR 0033: Auto-layout con Taffy y constraints (formato 1.6)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.7 y §9 (H16); implementa el ADR 0008

## Contexto

El ADR 0008 eligió Taffy, vía `taffy-layout` 4.1.1 (MIT), detrás de una interfaz `LayoutEngine`, con un modelo propio de diseñador en el formato. H16 lo implementa con el auto-layout de Figma: dirección, gap, padding, alineaciones, wrap, tamaños fijo, ajustar y llenar, hijos absolutos, y mínimos y máximos. También suma las constraints de los marcos sin auto-layout.

## Decisión

**Formato 1.6:**

- En marcos, componentes, conjuntos e instancias: `layout`. Si no está, el marco no tiene auto-layout.
- En cualquier nodo:
  - `layoutChild`: cómo se acomoda dentro de un auto-layout;
  - `minWidth`, `maxWidth`, `minHeight` y `maxHeight`;
  - `constraints`.

**Núcleo:**

- El núcleo no calcula el layout. Le pide las cajas a un `LayoutEngine` (`session.setLayoutEngine`), igual que pide las medidas de los textos a un `TextMeasurer`.
- `applyLayout` corre después de cada comando y después de medir los textos, porque un hijo que se ajusta usa su tamaño medido.
  - Recalcula desde el auto-layout más alto de la cadena afectada: un marco que se ajusta a su contenido cambia el tamaño de su padre.
  - Escribe la posición y el tamaño de cada hijo en la misma transacción. Un hijo absoluto no se mueve y la raíz se queda donde está.
  - **El resultado se guarda en el documento**, como en H13 y H15. Render, exportación y lectores no hacen layout.
- Redimensionar a mano un auto-layout que se ajustaba lo deja fijo en ese eje, como en Figma.
- **Constraints:** al redimensionar un marco sin auto-layout, cada hijo sigue la suya.
  - En horizontal: izquierda, derecha, centro, ambos lados o escala. En vertical, lo mismo.
  - Se aplican con la misma recursión que escala los grupos, así un grupo con una constraint se estira con sus hijos.
  - Un hijo rotado solo se traslada.

**`@oblicua-canvas/layout` (`TaffyLayoutEngine`):**

- Traduce el modelo de diseñador a Flexbox:

  | Formato                         | Flexbox                                             |
  | ------------------------------- | --------------------------------------------------- |
  | `fixed`                         | tamaño en px                                        |
  | `hug`                           | `auto`                                              |
  | `fill` en el eje principal      | `flex-grow` 1 con `flex-basis` 0                    |
  | `fill` en el otro eje           | `align-self: stretch`                               |
  | resto de los hijos              | `flex-shrink` 0 (no se achican)                     |
  | `primaryAlign` y `counterAlign` | `justify-content` y `align-items`                   |
  | `wrap`                          | `flex-wrap`, con `counterGap` como gap del otro eje |
  | `absolute: true`                | `position: absolute`                                |

- Lo oculto queda afuera del árbol.
- Taffy se carga con `import()` la primera vez que hace falta (ADR 0015).
- Los tests corren con el WASM real en Node.

## Consecuencias

- Coincide con el CSS que se va a exportar (H23), porque Taffy sigue el comportamiento de Chrome.
- Cada cambio dentro de un auto-layout arma un árbol de Taffy para la cadena afectada. Alcanza para el uso normal; una caché de árboles queda para el cierre de la Fase 2 (H18).
- Quedan pendientes:
  - **Grid**, que llega en H17;
  - vincular gap y padding a variables;
  - las alineaciones de texto por línea base;
  - **Interfaz:**
    - la sección del panel y Mayús+A, para agregar auto-layout a lo elegido;
    - reordenar arrastrando dentro de un auto-layout.

    Van en un commit aparte de este hito, como la interfaz de H15.
