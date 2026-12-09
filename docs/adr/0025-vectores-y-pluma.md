# ADR 0025: Vectores: pluma, edición de puntos, aplanar y pegar SVG

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.8 y §9 (H8); amplía ADR 0009 y 0021

## Contexto

Desde H1 el formato guarda vectores como redes (vértices, segmentos con tangentes y regiones), y desde H3 se dibujan. En H8 se crean y se editan en el lienzo, como en Figma: la pluma, la edición de puntos y manijas, convertir formas en vectores y pegar SVG de otras aplicaciones.

## Decisión

**Dónde vive cada parte.**

| Parte                                                                                                            | Paquete                                  |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Geometría de curvas: punto en `t`, caja exacta, partir una curva (De Casteljau), punto más cercano               | `@oblicua-canvas/vector` (`bezier.ts`)   |
| Operaciones puras sobre redes: normalizar, mover, insertar y borrar puntos, curva o esquina, manijas, path → red | `@oblicua-canvas/vector` (`edit.ts`)     |
| Lector de SVG propio, sin dependencias ni DOM: todos los comandos de `d` (también arcos) y las formas básicas    | `@oblicua-canvas/vector` (`svg.ts`)      |
| Comandos `setVectorNetwork`, `flattenNodes` y `pasteSvg`                                                         | `@oblicua-canvas/vector` (`commands.ts`) |
| Pluma (`PenTool`) y edición de puntos (`VectorEditor`): máquinas de estados sin DOM, probadas en Node            | `apps/web`                               |
| Overlay de la edición: contorno, puntos, manijas, vista previa de la pluma                                       | `@oblicua-canvas/renderer`               |

Los comandos de vectores viven en `@oblicua-canvas/vector` y no en `core`, porque necesitan su geometría y `core` no depende de ese paquete. Se definen con `defineCommand`, como todos, así que pasan por el historial, la sincronización y la API de plugins igual que los demás.

**La red se guarda normalizada**, como en Figma: su caja exacta (las curvas por sus extremos reales, no por sus controles) empieza en (0, 0) y `size` es esa caja. `setVectorNetwork` lo hace solo: si los puntos se salen, corre la transformación del nodo para que no se mueva en pantalla. Así `size` describe el vector para cualquier lector, y las cajas, el snapping y el panel de propiedades siguen funcionando sin conocer redes.

**Pluma (P):**

- Un clic agrega un punto recto. Clic y arrastrar, uno curvo: la manija de salida sigue al puntero y la de llegada es su reflejo. Con Alt, solo la de salida.
- Mayús lleva el segmento a múltiplos de 45°. Los puntos se ajustan a las guías y a píxeles enteros.
- Un clic en el primer punto cierra la forma y crea su región. Después la herramienta vuelve a Mover.
- Enter o Esc terminan una forma abierta. Un vector de un solo punto se borra.
- Cada punto es un paso del historial: deshacer saca el último.
- El vector nuevo no tiene relleno y tiene un trazo negro de 1 px. Va dentro del marco de abajo.

**Edición de puntos:**

- **Entrar y salir:** Enter o doble clic sobre un vector entran. Enter, Esc, un clic lejos del vector, otra herramienta, otra capa u otra página salen.
- **Elegir:**
  - un clic elige un punto, y Mayús suma o quita;
  - un clic en un segmento elige sus dos extremos;
  - en el vacío, un rectángulo elige varios;
  - Ctrl/⌘+A los elige todos.
- **Mover:** arrastrar mueve lo elegido (Mayús, en un eje; a píxeles enteros), y las flechas lo empujan 1 px (10 con Mayús).
- **Manijas:** se ven las de los puntos elegidos. Arrastrar una refleja el ángulo de la opuesta y conserva su largo; con Alt se mueve sola.
- **Doble clic:** en un punto alterna recto y curvo (las tangentes quedan alineadas, a un tercio de la distancia a cada vecino); en un segmento agrega un punto sin cambiar la forma.
- **Borrar:** Supr borra los puntos elegidos. Un punto que une dos segmentos se cura (queda un segmento entre sus vecinos, con sus manijas de afuera). Un extremo se lleva su segmento. Si no queda ningún punto, se borra el vector.
- Cada arrastre es un gesto (un paso del historial). Mientras se edita, se ve el contorno del vector en vez de su caja con manijas.

**Aplanar (Ctrl/⌘+E):**

- Rectángulos, elipses, polígonos, estrellas y líneas pasan a vectores que se ven igual: mismo lugar, relleno, trazo, nombre y orden.
- Los radios de las esquinas quedan como curvas.
- A diferencia de Figma, varias capas elegidas no se juntan en un solo vector: cada una se aplana por separado, hasta que lleguen las booleanas (Fase 2).

**Pegar SVG:**

- Un `<svg>` (o un `d` suelto) en el portapapeles se pega como vectores, centrados en la vista. Hay uno por figura, y si son varias van en un grupo.
- Se leen `<path>`, `<rect>`, `<circle>`, `<ellipse>`, `<line>`, `<polyline>` y `<polygon>`, con su relleno, su trazo y su regla de relleno.
- Las transformaciones y el CSS del SVG se ignoran: se pega la forma.

**Calidad:**

- Hay pruebas de propiedades:
  - partir una curva no cambia su forma;
  - borrar puntos al azar siempre deja una red válida.
- Los otros tests de geometría cubren:
  - cajas exactas;
  - el punto más cercano sobre una curva;
  - insertar puntos sin cambiar la forma;
  - curar al borrar;
  - las manijas reflejadas;
  - el lector de SVG (comandos relativos, números pegados, arcos con banderas pegadas, colores).
- La pluma y la edición de puntos se prueban en Node con una sesión real, y de punta a punta en los tres navegadores.

## Consecuencias

- Las redes con más de dos segmentos por vértice ya se leen, se dibujan y se editan punto por punto. La pluma todavía no crea ramificaciones, y elegir regiones para rellenarlas o vaciarlas es de la Fase 2 (con las booleanas).
- Las intenciones aleatorias de `core` no pueden usar los comandos de vectores (`core` no depende de `@oblicua-canvas/vector`). Las redes se cubren con sus propias pruebas de propiedades, y en la colaboración `network` es un valor atómico como cualquier otra propiedad.
- Pegar SVG ignora `transform`, `viewBox` y estilos CSS. Un SVG con transformaciones anidadas puede quedar distinto: se puede corregir después, o leerlas más adelante si hace falta.
- El portapapeles al pegar SVG no se prueba en WebKit, porque Playwright no deja copiar ahí.
