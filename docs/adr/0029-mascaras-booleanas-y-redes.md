# ADR 0029: Máscaras, operaciones booleanas vivas y redes vectoriales completas (formato 1.2)

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2, §4.5, §4.8 y §9 (H12); amplía ADR 0020, 0025 y 0028

## Contexto

H12 suma tres cosas de Figma:

- las máscaras ("Use as mask");
- las operaciones booleanas **vivas**: unión, resta, intersección y exclusión, que se recalculan cuando cambian sus hijos;
- la edición de redes vectoriales más allá de un camino: ramas y relleno por zonas con el balde.

El formato ya representaba redes con ramas y regiones desde H1. Faltaban las máscaras y el nodo booleano.

## Decisión

**Formato 1.2 (versión menor):**

- `isMask` (por defecto `false`) y `maskType` en todos los nodos de escena. `maskType` puede ser `alpha`, `vector` o `luminance` (por defecto `alpha`).
- Un nodo nuevo, `boolean`:
  - es un contenedor como el grupo, sin `size`; su caja es la de sus hijos y nunca está vacío;
  - tiene `booleanOperation`, más rellenos, trazos y las propiedades del trazo.
- La migración 1.1 → 1.2 solo cambia la versión. El JSON Schema 1.2 se publica junto a los anteriores.
- `isGroupLike` (en `@oblicua-canvas/format`) agrupa lo que comparten grupos y booleanas:
  - la caja es la de los hijos;
  - al escalar, se escalan los hijos;
  - si se vacía, se borra (también en la reparación de Loro);
  - no captura lo que se arrastra encima.

**Booleanas vivas:**

- La forma se calcula en la escena, no se guarda. `@oblicua-canvas/vector` define el puerto `PathBoolean` y cómo se juntan las áreas (`nodeAreas`, `booleanResult`):
  - las formas aportan su contorno;
  - los vectores, sus regiones;
  - los grupos, las de sus hijos;
  - las booleanas anidadas, su resultado;
  - las líneas, los textos y lo oculto no aportan área.
- El renderer implementa el puerto con PathOps de Skia (`canvasKitPathBoolean`):
  - las cuadráticas pasan a cúbicas exactas;
  - las cónicas, a cúbicas con el factor 4w / (3(1 + w)).
- La escena recibe el puerto (`SceneOptions.pathOps`). Sin él, por ejemplo en los tests sin WASM, aproxima con la unión.
- Cuando cambia cualquier descendiente, la escena rehace las booleanas que lo contienen.
- El resultado es una geometría `path` más. Por eso funcionan sin código aparte:
  - el dibujo, la caja y el descarte por vista;
  - el hit-testing;
  - la exportación.
- Los hijos de una booleana no se dibujan, y en el lienzo solo se toman donde se ve el resultado.
- Al crear una booleana, toma los rellenos y trazos de la capa de más abajo.
- Aplanar (Ctrl/⌘+E) convierte una booleana en un vector con su forma exacta.
- Atajos de Figma: Alt+Mayús+U, S, I y E. Con una booleana elegida, la sección del panel cambia la operación.

**Máscaras:**

- Al dibujar los hijos de un contenedor, una máscara no se dibuja: recorta a todos los hermanos de encima.
  - `alpha` y `luminance`: el contenido va en una capa y la máscara se compone encima con `DstIn`. Con `luminance`, la máscara pasa antes por un filtro de luminancia.
  - `vector`: recorta con la forma (nítida a cualquier zoom).
  - Si la máscara no toca la vista, lo que recorta no se dibuja.
- En el lienzo, una máscara no se toma con el puntero, y lo enmascarado solo se toma dentro de ella.
- En SVG va como `<mask>` (alfa con `mask-type:alpha`, luminancia por defecto) o como `<clipPath>` (`vector`).
- Ctrl/⌘+Alt+M:
  - con una capa, la vuelve máscara o deja de serlo;
  - con varias, las agrupa en un "Grupo de máscara" y la de abajo enmascara a las demás.
- En el panel de capas, la máscara se marca con su ícono. En el de propiedades está "Usar como máscara" y, si la capa es máscara, su tipo.

**Redes vectoriales:**

- `networkFaces` encuentra las caras acotadas de la red tratada como grafo plano. En cada vértice, las medias aristas se ordenan por la dirección de su tangente y se recorre siempre girando hacia el mismo lado. Las ramas sueltas no encierran nada.
- **Balde** (B dentro de la edición de puntos; V vuelve a los puntos):
  - un clic rellena la cara de abajo o, si ya estaba rellena, la vacía;
  - las regiones se rehacen como una por cara rellena; una región que cubría dos caras se parte;
  - la cara bajo el puntero se resalta.
- **Pluma con ramas:** con un vector elegido, un clic en uno de sus puntos sigue dibujando desde ahí. Si el punto ya tenía dos segmentos, sale una rama. Un clic en otro punto del mismo vector une y termina el camino.

## Consecuencias

- Calcular una booleana cuesta PathOps cada vez que cambia: está bien para el uso normal. Una caché por versión de los hijos queda para el cierre de la Fase 2 (H18), si hace falta.
- Quedan pendientes:
  - **Segmentos que se cruzan:** las caras suponen que no se cruzan fuera de los vértices. Figma los parte en el cruce; acá todavía no.
  - **Agujeros sueltos:** una cara que rodea otra parte suelta de la red no la descuenta.
  - **Textos:** no aportan área a una booleana; haría falta vectorizarlos con el motor de texto.
  - **El nombre "Exclusión"** se comparte con el modo de fusión. En inglés queda "Exclusion", no el "Exclude" de Figma.
