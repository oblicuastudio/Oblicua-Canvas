# ADR 0067: Plantillas de pizarra

- **Estado:** Aceptada
- **Fecha:** 2026-12-13

## Contexto

Hito W6 del [plan de la Pizarra](../informes/plan-pizarra.md): plantillas para empezar rápido, como las de FigJam, en la comunidad del Inicio.

## Decisión

**Seis plantillas de pizarra:** lluvia de ideas, retrospectiva, diagrama de flujo, mapa mental, mapa de recorrido del usuario y planificación semanal.

- Se arman con **los mismos comandos del editor** (`createSticky`, `createShapeWithText`, `createConnector`, `createSection`, `createStamp`) sobre una sesión nueva, en vez de escribir el JSON a mano como las de diseño. Así cada pieza sale con sus textos y sus reglas (los conectores pegados a sus formas, con su camino), y siempre es válida con la versión actual del formato.
- La página queda marcada `mode: 'whiteboard'`: la plantilla **abre en el modo Pizarra**. Su fondo es el del lienzo claro.
- Las secciones van **blancas** (las del editor son oscuras, pensadas para el lienzo oscuro).

**En el Inicio:**

- Cada plantilla dice de qué tipo es (`design` o `whiteboard`). La sección Comunidad suma un **filtro a la vista**: Todas · Diseño · Pizarra. Las de pizarra llevan la marca "Pizarra" en su tarjeta.
- Con el doble de plantillas, las miniaturas pasaron a dibujarse **de a una**, solo las de las tarjetas que se ven (o están por verse), y se saltean si la tarjeta ya no está. Antes se dibujaban todas a la vez y trababan la pantalla (y la apertura de un archivo).

## Consecuencias

- El contenido de las plantillas está en castellano, como el de las de diseño.
- Una sección nueva dibujada en la Pizarra sigue saliendo oscura; aclararla según el modo queda pendiente.
