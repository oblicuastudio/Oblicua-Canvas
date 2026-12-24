# Formato `.ocanvas` 1.7

> **Estado:** estable desde Oblicua Canvas 0.1.0 (hito H10, diciembre de 2026). Todo cambio incompatible sube la versión mayor y trae su migración; los agregados compatibles (campos opcionales nuevos) suben la menor. El ejemplo completo está en [`fixtures/demo.ocanvas.json`](../../packages/format/fixtures/demo.ocanvas.json).
>
> **1.1** (H11) agrega rellenos de imagen, efectos (`effects`) y assets en línea en la variante JSON. **1.2** (H12) agrega las máscaras (`isMask`, `maskType`) y el nodo `boolean`. **1.3** (H13) agrega los componentes y las instancias. **1.4** (H14) agrega las variantes y las propiedades de componente. **1.5** (H15) agrega las variables y los estilos locales. **1.6** (H16) agrega el auto-layout y las constraints. **1.7** (H17) agrega el auto-layout en grilla. Un archivo anterior se abre sin cambios (cada migración solo sube la versión).

El formato de Oblicua Canvas es abierto y está documentado para que cualquiera pueda leer y escribir documentos desde código, sin depender del editor.

- **Esquema validable:** [`packages/format/schema/ocanvas-1.7.schema.json`](../../packages/format/schema/ocanvas-1.7.schema.json) (JSON Schema draft 2020-12; los de las versiones anteriores siguen publicados al lado). Se genera desde el esquema Zod de `@oblicua-canvas/format` y un test verifica que esté al día.
- **SDK:** `@oblicua-canvas/format` (TypeScript), para leer, validar, migrar y escribir.
- **Ejemplos:** [`packages/format/fixtures/`](../../packages/format/fixtures/).

## Contenedor

| Variante        | Uso                                                                                                          | Estado     |
| --------------- | ------------------------------------------------------------------------------------------------------------ | ---------- |
| `.ocanvas.json` | Un único JSON. Para tests, ejemplos, diffs en git y archivos chicos.                                         | Disponible |
| `.ocanvas`      | ZIP con `mimetype`, `manifest.json`, `document.json` (este mismo JSON), `assets/` y el estado CRDT opcional. | Disponible |

El `.ocanvas` es un ZIP con estas entradas:

| Entrada                 | Contenido                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `mimetype`              | `application/vnd.oblicua.ocanvas+zip`. Es la primera entrada y va sin comprimir: un programa reconoce el archivo leyendo los primeros bytes. |
| `manifest.json`         | `formatVersion`, `generator`, `modified` (ISO 8601), `pages` (`id` y `name`), `assets` (`path`, `sha256`, `size`) y `thumbnail`.             |
| `document.json`         | El documento, igual que un `.ocanvas.json`. **Es lo que manda:** si el manifiesto no coincide, se ignora el manifiesto.                      |
| `assets/<sha256>.<ext>` | Archivos embebidos (imágenes y fuentes, desde la Fase 2), nombrados por su hash para no repetirlos.                                          |
| `thumbnail.png`         | Miniatura opcional.                                                                                                                          |
| `state/document.loro`   | Opcional, reservado: el estado CRDT con historial. Oblicua Canvas todavía no lo escribe.                                                     |

## Estructura

```json
{
  "formatVersion": "1.10",
  "generator": "Oblicua Canvas 0.1.0",
  "document": {
    "id": "doc000000001",
    "type": "document",
    "name": "Mi diseño",
    "colorSpace": "srgb",
    "children": [{ "id": "page00000001", "type": "page", "name": "Página 1", "children": [] }]
  }
}
```

- `formatVersion` (obligatorio): `"mayor.menor"`.
- `generator` (opcional): programa que escribió el archivo.
- `document`: la raíz. Contiene una o más páginas, y cada página contiene nodos de escena.
- `comments` (opcional, 1.8): hilos de comentarios. Ver [Comentarios](#comentarios).
- `assets` (opcional, solo en `.ocanvas.json`): `{ "<sha256>": { "mime": "image/png", "data": "<base64>" } }`. En el `.ocanvas` los assets van como archivos en `assets/` y este campo no se usa.

## Árbol y orden

```
document → page → section | frame | group | rectangle | ellipse | polygon | star | line | vector | text
                  section contiene cualquier nodo de escena (también otras secciones);
                  frame y group contienen nodos de escena menos secciones; las formas no contienen nada.
```

- **El orden de `children` es el orden de pintado:** el primero queda abajo y el último arriba.
- **Un grupo nunca está vacío.**
- **Los ids son únicos en todo el documento:** de 1 a 64 caracteres `[0-9A-Za-z_-]`. Oblicua Canvas genera 12 caracteres base62 aleatorios.

## Coordenadas

- Unidades en píxeles del documento. El eje _x_ crece a la derecha y el eje _y_ hacia abajo.
- `transform` es una matriz afín `[a, b, c, d, e, f]` **relativa al padre**, con la misma convención que SVG y Canvas:
  `x′ = a·x + c·y + e`, `y′ = b·x + d·y + f`. La identidad es `[1, 0, 0, 1, 0, 0]`; una traslación pura es `[1, 0, 0, 1, x, y]`.
- `size` es el tamaño del nodo en su propio espacio: el nodo ocupa de `(0, 0)` a `(width, height)` antes de aplicar `transform`.
- Los grupos tienen `transform` pero no `size`: su caja es la unión de las cajas de sus hijos.
- Las páginas no tienen `transform`: su espacio es el del lienzo.

## Propiedades comunes de los nodos de escena

| Propiedad                                        | Tipo                                                            | Por defecto   |
| ------------------------------------------------ | --------------------------------------------------------------- | ------------- |
| `id`                                             | id                                                              | (obligatorio) |
| `type`                                           | tipo de nodo                                                    | (obligatorio) |
| `name`                                           | texto                                                           | `""`          |
| `visible`                                        | booleano                                                        | `true`        |
| `locked`                                         | booleano                                                        | `false`       |
| `opacity`                                        | 0 a 1                                                           | `1`           |
| `blendMode`                                      | modo de fusión                                                  | `"normal"`    |
| `transform`                                      | matriz                                                          | identidad     |
| `exportSettings`                                 | lista de `{ format: "png" \| "svg" \| "pdf", scale, suffix }`   | `[]`          |
| `effects`                                        | lista de efectos (desde 1.1, ver [Efectos](#efectos))           | `[]`          |
| `isMask`                                         | booleano (desde 1.2, ver [Máscaras](#máscaras))                 | `false`       |
| `maskType`                                       | `"alpha"` \| `"vector"` \| `"luminance"`                        | `"alpha"`     |
| `componentRef`                                   | id (desde 1.3; solo en copias dentro de instancias)             | —             |
| `overrides`                                      | lista de nombres de propiedades (desde 1.3)                     | —             |
| `propertyRefs`                                   | `{ visible?, characters?, componentId? }` (desde 1.4)           | —             |
| `boundVariables`                                 | `{ [propiedad]: idDeVariable }` (desde 1.5)                     | —             |
| `styleIds`                                       | `{ fill?, stroke?, effect?, text? }` (desde 1.5)                | —             |
| `variableModes`                                  | `{ [idDeColección]: idDeModo }` (desde 1.5; también en páginas) | —             |
| `layoutChild`                                    | `{ horizontal, vertical, absolute }` (desde 1.6)                | —             |
| `minWidth`, `maxWidth`, `minHeight`, `maxHeight` | números ≥ 0 (desde 1.6)                                         | —             |
| `constraints`                                    | `{ horizontal, vertical }` (desde 1.6)                          | left, top     |
| `pluginData`                                     | `{ [idDelPlugin]: { [clave]: texto } }`                         | `{}`          |

Los nodos con forma propia (todos menos `group`) suman:

| Propiedad          | Tipo                                    | Por defecto   |
| ------------------ | --------------------------------------- | ------------- |
| `size`             | `{ width, height }` ≥ 0                 | (obligatorio) |
| `fills`            | lista de pinturas                       | `[]`          |
| `strokes`          | lista de pinturas                       | `[]`          |
| `strokeWeight`     | ≥ 0                                     | `1`           |
| `strokeAlign`      | `"inside"` \| `"center"` \| `"outside"` | `"center"`    |
| `strokeDashes`     | lista de longitudes ≥ 0                 | `[]`          |
| `strokeCap`        | `"none"` \| `"round"` \| `"square"`     | `"none"`      |
| `strokeJoin`       | `"miter"` \| `"round"` \| `"bevel"`     | `"miter"`     |
| `strokeMiterLimit` | ≥ 1                                     | `4`           |

## Tipos de nodo

| Tipo           | Propiedades propias                                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frame`        | `children`, `cornerRadius` (número o `[arriba-izq, arriba-der, abajo-der, abajo-izq]`), `clipsContent` (`true`)                                                                   |
| `component`    | Como `frame`, más `description` (texto) y `propertyDefinitions`. Es un componente principal (desde 1.3)                                                                           |
| `componentSet` | Como `frame`, más `description` y `propertyDefinitions`. Sus hijos son las variantes (desde 1.4)                                                                                  |
| `instance`     | Como `frame`, más `componentId` (id del componente) y `propertyValues` (desde 1.4). Sus hijos son copias (desde 1.3)                                                              |
| `section`      | `children`, `fills`, `strokes`, `size`. Zona con nombre del lienzo (desde 1.11): va en la página o dentro de otra sección, nunca en un marco o un grupo; no recorta               |
| `group`        | `children` (al menos uno)                                                                                                                                                         |
| `boolean`      | `children` (al menos uno), `booleanOperation` (`"union"` \| `"subtract"` \| `"intersect"` \| `"exclude"`), `fills`, `strokes` y las propiedades del trazo; sin `size` (desde 1.2) |
| `rectangle`    | `cornerRadius`                                                                                                                                                                    |
| `ellipse`      | — (elipse inscrita en `size`)                                                                                                                                                     |
| `polygon`      | `pointCount` (3 a 100, por defecto 3), `cornerRadius`                                                                                                                             |
| `star`         | `pointCount` (por defecto 5), `innerRadius` (0 a 1, por defecto 0,382), `cornerRadius`                                                                                            |
| `line`         | — (de `(0, 0)` a `(width, 0)`; el alto es 0)                                                                                                                                      |
| `vector`       | `network` (red vectorial)                                                                                                                                                         |
| `text`         | `characters`, `style`, `styleRuns` (por defecto `[]`), `autoResize` (`"none"` \| `"height"` \| `"width-and-height"`)                                                              |
| `page`         | `children`, `background` (color), `guides` (`[{ "axis": "x" \| "y", "offset": número }]`, por defecto `[]`)                                                                       |
| `document`     | `children` (páginas, al menos una), `colorSpace` (`"srgb"` \| `"display-p3"`)                                                                                                     |

## Color y pinturas

- Un color es `{ r, g, b, a }` con canales de 0 a 1 (`a` es 1 por defecto), en el espacio de color del documento.
- Pintura sólida: `{ "type": "solid", "color": … }`.
- Gradiente: `{ "type": "linear-gradient" | "radial-gradient" | "angular-gradient" | "diamond-gradient", "stops": [{ "position": 0..1, "color": … }, …], "transform": … }`. El `transform` lo ubica en el espacio normalizado del nodo (0..1); la posición de cada tipo está en [Cómo se dibuja](#cómo-se-dibuja).
- Imagen (desde 1.1): `{ "type": "image", "asset": "<sha256>", "imageSize": { "width", "height" }, "scaleMode": "fill" | "fit" | "crop" | "tile", "transform": …, "scale": 1, "filters": { "exposure", "contrast", "saturation" } }`. `asset` es el SHA-256 (hexadecimal) de los bytes, que están en los assets del archivo. `imageSize` es el tamaño en píxeles: alcanza para ubicar la imagen sin decodificarla. Los ajustes van de -1 a 1 (0 = sin cambios).
- Toda pintura admite `opacity`, `visible` y `blendMode`.

## Efectos

Desde 1.1, cada nodo de escena tiene `effects`, en orden:

| Efecto            | Propiedades (por defecto, como Figma)                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `drop-shadow`     | `color` (negro al 25 %), `offset` (`{ x: 0, y: 4 }`), `radius` (4), `spread` (0), `visible` (`true`), `blendMode` (`normal`) |
| `inner-shadow`    | Las mismas que `drop-shadow`.                                                                                                |
| `layer-blur`      | `radius` (4), `visible`                                                                                                      |
| `background-blur` | `radius` (4), `visible`                                                                                                      |

## Máscaras

Desde 1.2, un nodo con `isMask: true` no se ve: recorta a los hermanos que están **encima** de él en el mismo contenedor, hasta el final de la lista (como "Use as mask" de Figma). Lo que está debajo no se recorta. Una segunda máscara más arriba recorta a los suyos, que además siguen recortados por la primera.

- `alpha`: recorta por la opacidad de lo que dibuja la máscara (rellenos, trazos, hijos y efectos).
- `vector`: recorta por la forma, sin importar el relleno.
- `luminance`: recorta por la luminancia de lo que dibuja (blanco: se ve; negro: no).

## Componentes e instancias

Desde 1.3, un `component` es un marco reutilizable y una `instance`, una copia viva de uno.

- Los hijos de una instancia son copias reales de los del componente, cada una con `componentRef`: el id del nodo del que es copia. Un lector que no conoce los componentes dibuja la instancia como un marco común.
- Cuando cambia el componente, cada copia toma los valores de su original, salvo las propiedades nombradas en su `overrides`. Esas se cambiaron a mano en la instancia.
  - En la raíz de la instancia nunca se copian `transform` ni `componentId`.
  - Una copia de una instancia anidada sigue a su original, que es la instancia dentro del componente, con sus propios overrides.
- Las capas que se agregan al componente aparecen en sus instancias, y las que se borran desaparecen. El orden es el del componente.
- Dentro de una instancia no se agregan, borran ni mueven capas: se ocultan (`visible` pasa a ser un override).
- Si el componente principal ya no existe, la instancia queda como está.

**Variantes (desde 1.4).** Un `componentSet` agrupa componentes que son variantes de lo mismo. El nombre de cada variante dice sus valores: `"Tamaño=Grande, Estado=Activo"`. Las propiedades de variante salen de esos nombres, no se guardan aparte. Una instancia de una variante apunta a ella con `componentId`: cambiar de variante es apuntar a otra.

**Propiedades de componente (desde 1.4).** `propertyDefinitions` va en el componente o, si es una variante, en su conjunto. Es un objeto por nombre, cada uno con su `type` y su `defaultValue`:

- `boolean`: controla la visibilidad de las capas vinculadas;
- `text`: controla el texto (`characters`);
- `instance-swap`: controla el componente de una instancia anidada. Su valor es el id de un componente.

**Componentes de código (desde 1.9).** Un `component` o un `componentSet` puede tener `codeBindings`: el componente del repositorio al que corresponde. Al exportar a React, sus instancias van como ese componente en lugar de su marcado:

```json
{ "package": "@acme/ui", "export": "Button", "props": { "Estilo": "variant" } }
```

- `package`: de dónde se importa. `export`: el nombre que se importa (un identificador de JavaScript).
- Las props salen de las propiedades de variante (del nombre de la variante) y de las propiedades de componente de tipo `boolean` y `text` de la instancia. `props` cambia el nombre de alguna; las demás van en camelCase ("Etiqueta" → `etiqueta`).

Las capas del componente se vinculan con `propertyRefs`, que nombra la propiedad que controla `visible`, `characters` o `componentId`. La instancia guarda sus valores en `propertyValues`; lo que no está ahí usa el valor por defecto. Los valores de las propiedades no son overrides. Un lector que no conoce las propiedades ve las capas como quedaron guardadas.

## Variables y estilos

Desde 1.5, la raíz del documento tiene `variableCollections`, `variables` y `styles`.

- **Colección:** `{ id, name, modes: [{ id, name }], defaultModeId }`. Por ejemplo, una colección "Tema" con los modos "Claro" y "Oscuro".
- **Variable:** `{ id, name, collectionId, type, valuesByMode }`.
  - `type` es `color`, `number`, `string` o `boolean`.
  - Cada valor puede ser un alias de otra variable: `{ "alias": id }`. Los alias no pueden formar ciclos.
- **Estilo:** `paint` (con `paints`), `text` (con `style`, que tiene los mismos campos que un tramo de texto) o `effect` (con `effects`).

**Cómo se vinculan:**

- `boundVariables` vincula propiedades de un nodo a variables.
  - `"fills/0"` es el color de la primera pintura, que tiene que ser sólida. Lo mismo vale para `"strokes/<i>"`.
  - También se pueden vincular `opacity`, `cornerRadius`, `strokeWeight`, `width`, `height`, `characters` y `visible`.
- `styleIds` aplica estilos.
- `variableModes` elige el modo de cada colección para un nodo y todo lo que tiene adentro. Sin él vale el del contenedor más cercano que lo elige o, si ninguno lo hace, el modo por defecto.

**Lo que muestra un lector.** El valor resuelto de cada variable y de cada estilo también se guarda en la propiedad común del nodo (`fills`, `opacity`…). Un lector que no conoce las variables ve el documento como quedó. Cambiar a mano una propiedad vinculada la desvincula, como en Figma.

## Auto-layout y constraints

Desde 1.6, los marcos, componentes, conjuntos e instancias pueden tener `layout`, como el auto-layout de Figma:

```json
{
  "mode": "horizontal",
  "gap": 8,
  "padding": { "top": 12, "right": 16, "bottom": 12, "left": 16 },
  "primaryAlign": "start",
  "counterAlign": "center",
  "wrap": false,
  "counterGap": 0,
  "sizing": { "horizontal": "hug", "vertical": "hug" }
}
```

- **`mode`**: `horizontal` o `vertical`, la dirección del eje principal.
- **Alineación:** `primaryAlign` (`start`, `center`, `end` o `space-between`) va en el eje principal y `counterAlign` (`start`, `center` o `end`) en el otro.
- **Varias filas:** con `wrap` los hijos pasan a la fila siguiente, separadas por `counterGap`.
- **`sizing`**: el marco tiene tamaño fijo (`fixed`) o se ajusta a su contenido (`hug`), en cada eje.
- **Cada hijo** se acomoda según su `layoutChild`:
  - `horizontal` y `vertical` valen `fixed` (su tamaño), `hug` (si es un auto-layout, se ajusta a su contenido) o `fill` (llena el espacio que sobra en el eje principal o se estira en el otro);
  - `absolute: true` lo saca del flujo: se queda donde está.
- **Límites:** `minWidth`, `maxWidth`, `minHeight` y `maxHeight` acotan los tamaños.
- **Lo oculto no ocupa lugar.**
- **El resultado se guarda.** La posición y el tamaño de cada hijo quedan en su `transform` y su `size`: un lector que no hace layout ve el resultado. Las reglas son las de Flexbox de CSS.

**Grilla (desde 1.7).** Con `mode: "grid"`, los hijos van en las celdas de `columns` × `rows`.

- **Pistas:** cada columna o fila es un ancho en px, `"auto"` o una fracción del espacio que sobra (`"1fr"`), como en CSS Grid. Las filas que falten se agregan en `auto`.
- **Separación:** `gap` separa columnas y `counterGap` separa filas.
- **Lugar de cada hijo:** `layoutChild.gridColumn` y `gridRow` dicen dónde va: `{ start, span }`, con las líneas contadas desde 1. Sin ellos, va en el siguiente lugar libre.
- **Llenar:** `fill` estira al hijo en su celda.

**Constraints.** En un marco sin auto-layout, cuando el marco cambia de tamaño cada hijo sigue su `constraints`:

- en horizontal: `left`, `right`, `center`, `left-right` (se estira) o `scale`;
- en vertical: `top`, `bottom`, `center`, `top-bottom` o `scale`.

## Texto

`style` agrupa `fontFamily` (`"Manrope"`), `fontWeight` (400), `fontStyle` (`"normal"`), `fontSize` (16), `lineHeight` (`{ "unit": "auto" }`, o `px` / `percent` con `value`), `letterSpacing` (`{ "unit": "px", "value": 0 }`), `textAlign`, `verticalAlign`, `textDecoration` y `textCase`. `styleRuns` da estilo propio a partes del texto: `[{ "start": 0, "end": 4, "style": { "fontWeight": 700 } }]`. Los índices son en unidades UTF-16 (`end` no se incluye) y los tramos van ordenados, sin superponerse. Cada `style` cambia solo algunos campos: `fontFamily`, `fontWeight`, `fontStyle`, `fontSize`, `lineHeight`, `letterSpacing`, `textDecoration`, `textCase` y `fills`; el resto sale de `style` y de `fills` del texto. Un lector que no los conoce dibuja todo con `style`.

`autoResize` dice cómo cambia el tamaño del texto: `"width-and-height"` (ancho automático: no corta líneas por ancho), `"height"` (ancho fijo y alto automático) o `"none"` (tamaño fijo; el texto puede desbordar y `verticalAlign` lo ubica en la caja). En los modos automáticos, `size` guarda lo que el texto ocupa según el editor que lo escribió: un lector no necesita un motor de texto para saber su tamaño. El interlineado en `px` o `percent` reparte el espacio sobrante mitad arriba y mitad abajo de cada línea; `auto` usa el de la fuente. El espaciado en `percent` es relativo a `fontSize`. `textCase` transforma lo que se ve, no `characters`.

## Redes vectoriales

```json
"network": {
  "vertices": [{ "x": 0, "y": 100 }, { "x": 50, "y": 0 }, { "x": 100, "y": 100 }],
  "segments": [
    { "start": 0, "end": 1, "tangentStart": { "x": 0, "y": -40 }, "tangentEnd": { "x": -20, "y": 0 } },
    { "start": 1, "end": 2 },
    { "start": 2, "end": 0 }
  ],
  "regions": [{ "windingRule": "nonzero", "loops": [[0, 1, 2]] }]
}
```

(Un triángulo cerrado, con el primer lado curvo y la región rellena.)

- Los vértices están en coordenadas locales del nodo. Oblicua Canvas guarda la red normalizada, como Figma: su caja exacta (las curvas por sus extremos reales) empieza en (0, 0) y `size` es esa caja. Un lector puede recibir redes que no lo están y tiene que dibujarlas igual.
- Cada segmento une dos vértices por índice. Las tangentes son relativas a cada vértice (los puntos de control de la Bézier cúbica son `inicio + tangentStart` y `fin + tangentEnd`); `(0, 0)` es una recta.
- Una región es uno o más bucles cerrados de segmentos.
- Un path SVG es una red cuyos vértices tienen como máximo dos segmentos.

## Cómo se dibuja

Reglas de render que tiene que seguir cualquier implementación para que un archivo se vea igual en todas. Las verifica el renderer de Oblicua Canvas con snapshots (`packages/renderer/test`).

**Orden de pintado.** Los hijos se pintan en el orden de la lista: el primero queda abajo. Dentro de un nodo, primero los rellenos (en orden: el primero abajo), después los hijos y por último los trazos. En un marco, los trazos quedan encima de sus hijos. Si `clipsContent` es `true`, los hijos se recortan con la forma del marco, radios incluidos; el trazo del marco no se recorta.

**Gradientes.** `transform` lleva del espacio del gradiente al espacio normalizado del nodo, donde (0, 0) es la esquina superior izquierda y (1, 1) la inferior derecha de su `size`. Con la identidad:

| Tipo               | Posición                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `linear-gradient`  | De (0, 0,5) a (1, 0,5).                                                                           |
| `radial-gradient`  | Centro en (0,5, 0,5); la posición 1 está a 0,5 del centro (toca (1, 0,5)).                        |
| `angular-gradient` | Centro en (0,5, 0,5); empieza en dirección a (1, 0,5) y gira en sentido horario una vuelta.       |
| `diamond-gradient` | Centro en (0,5, 0,5); la posición es 2 · (\|x − 0,5\| + \|y − 0,5\|): un rombo que toca (1, 0,5). |

Las paradas se ordenan por `position` (a igual posición se respeta el orden de la lista). Antes de la primera y después de la última se extiende el color del extremo. Los colores se interpolan sin premultiplicar, en el espacio de color del documento.

**Polígonos y estrellas.** Los vértices están sobre una circunferencia, empezando por el de arriba y en sentido horario; en la estrella se alternan las puntas (radio 1) y los vértices interiores (radio `innerRadius`). Después la forma se estira para ocupar exactamente su `size`: un triángulo apoya su base abajo. `cornerRadius` reemplaza cada vértice por un arco tangente a sus dos lados; si no entra, el radio se achica hasta la mitad del lado más corto.

**Radios de rectángulos y marcos.** Si la suma de dos radios vecinos supera el lado, todos los radios se reducen en la misma proporción.

**Trazos.** `inside` y `outside` solo existen en formas cerradas; las líneas y los vectores sin regiones se trazan centrados. Una lista de `strokeDashes` impar se repite para quedar par (como en SVG), y una lista cuya suma es 0 es un trazo continuo.

**Vectores.** Se rellenan solo las regiones (cada una con su `windingRule`); los segmentos forman el contorno que se traza.

**Opacidad y fusión.** La `opacity` de un nodo se aplica al nodo entero: su relleno y su trazo no se transparentan entre sí, ni los hijos de un grupo o marco. Un `blendMode` distinto de `normal` fusiona el resultado del nodo con lo que está debajo. En un contenedor, `pass-through` no aísla: cada hijo se fusiona directamente con lo de abajo.

**Imágenes.** La imagen ocupa el nodo según `scaleMode`: `fill` la escala para cubrir la caja y la centra (lo que sobra se recorta); `fit` la escala para que entre entera y la centra (el resto queda transparente); `crop` usa `transform`, que lleva del cuadrado unidad de la imagen al espacio normalizado del nodo (0..1); `tile` la repite desde la esquina, cada copia de `imageSize × scale`. Los ajustes son una matriz de color: primero la saturación (con los pesos de luminancia de Rec. 709), después la exposición (× 2^exposure) y el contraste alrededor del gris medio (× (1 + contrast)). Mientras la imagen no está disponible, se dibuja un gris tenue.

**Efectos.** El radio de desenfoque equivale a dos sigmas de un desenfoque gaussiano (sigma = radius / 2).

- Las sombras exteriores se dibujan debajo del nodo entero (rellenos, hijos y trazos), a partir de su silueta: `spread` la agranda (o la achica, si es negativo) antes de desenfocarla.
- Las sombras interiores se dibujan sobre los rellenos y debajo de los hijos, recortadas a la forma: son lo que queda afuera de la forma, corrido por `offset`, con `spread` hacia adentro.
- `layer-blur` desenfoca el nodo entero, sombras incluidas.
- `background-blur` desenfoca lo que está detrás del nodo, dentro de su forma; se nota cuando los rellenos son transparentes.
- La opacidad del nodo también se aplica a sus sombras.

**Operaciones booleanas.** La forma de un nodo `boolean` es la combinación de las áreas de sus hijos, cada una llevada a su espacio con la transformación del hijo. Sus hijos no se dibujan: el resultado se pinta con los rellenos y trazos del nodo `boolean`, con los gradientes y las imágenes ubicados en la caja del resultado.

- Áreas de cada hijo: la forma de rectángulos, marcos, elipses, polígonos y estrellas; las regiones de un vector; la unión de los hijos de un grupo; el resultado de un `boolean` anidado. Las líneas, los textos y lo oculto no aportan área.
- `union`: todo lo que cubre algún hijo. `subtract`: el primer hijo (el de más abajo) menos todos los demás. `intersect`: lo que cubren todos. `exclude`: lo que cubre una cantidad impar de hijos.
- Como un grupo, su caja es la de sus hijos y nunca está vacío.

**Texto.** Se dibuja con SkParagraph (HarfBuzz e ICU): cortes de línea y texto bidireccional como en un navegador. Los rellenos pintan el texto en el espacio de su caja; los de un tramo reemplazan a los del texto en ese tramo. Una familia que el lector no tiene se dibuja con una de reemplazo, sin cambiar el documento.

## Comentarios

Desde 1.8, `comments` guarda los hilos de comentarios del documento. No son parte del diseño: no se dibujan ni se exportan como imagen, SVG o PDF.

```json
{
  "id": "hilo00000001",
  "page": "page00000001",
  "position": { "x": 120, "y": 80 },
  "node": "frame0000001",
  "offset": { "x": 20, "y": 30 },
  "resolved": false,
  "messages": [
    {
      "id": "msj000000001",
      "author": "Ana",
      "body": "¿Más aire arriba?",
      "createdAt": "2026-12-08T12:00:00.000Z"
    },
    {
      "id": "msj000000002",
      "author": "Beto",
      "body": "Hecho",
      "createdAt": "2026-12-08T12:05:00.000Z"
    }
  ]
}
```

- `page`: página del hilo. `position`: su lugar en la página, en sus coordenadas.
- `node` (opcional): nodo al que está anclado. El hilo se mueve con él: su lugar es `offset`, en el espacio propio del nodo. Si el nodo ya no existe, vale `position`.
- `resolved` (opcional): el hilo está resuelto.
- `messages`: uno o más. El primero abre el hilo y los demás son respuestas, en orden. Cada uno tiene `author` (hasta 64 caracteres), `body` (de 1 a 10.000), `createdAt` y, si se editó, `editedAt`, en ISO 8601.

## Prototipado

Desde 1.10, cada capa puede tener `interactions` y cada página `prototypeStart` (el marco donde empieza el prototipo).

```json
{
  "trigger": "click",
  "action": {
    "type": "navigate",
    "destination": "frame0000002",
    "transition": { "type": "push", "direction": "left", "duration": 300, "easing": "ease-out" }
  }
}
```

- `trigger`: `click`, `hover` o `after-delay` (con `delay` en ms).
- `action`: `navigate` (a un marco de primer nivel, con `transition`), `back` (al marco anterior) u `open-url` (con `url`).
- `transition.type`: `instant`, `dissolve`, `slide-in` o `push`; `direction` dice desde dónde entra el destino.

## Guías de los marcos

Desde 1.13, un marco (o componente, conjunto o instancia) puede tener `layoutGuides`: columnas, filas y cuadrículas que ayudan a diseñar. No acomodan a los hijos ni se exportan.

```json
{
  "layoutGuides": [
    { "type": "columns", "count": 12, "alignment": "stretch", "gutter": 24, "margin": 80 },
    { "type": "grid", "size": 8, "color": { "r": 1, "g": 0, "b": 0, "a": 0.1 } }
  ]
}
```

- `columns` y `rows`: `count`, `gutter` (espacio entre ellas) y `margin` (desde el borde). Con `alignment: "stretch"` se reparten el marco; con `start`, `center` o `end` miden `size` y salen de ese lado (`center` no usa el margen).
- `grid`: líneas cada `size` píxeles en los dos ejes.
- `visible` y `color` son comunes a todas.

## Secciones y estado de página

Desde 1.11 hay **secciones** (`section`): zonas con nombre del lienzo para ordenar marcos, como en Figma. Tienen caja (`size`), rellenos y trazos, y contienen cualquier nodo de escena. Van en la página o dentro de otra sección; un marco o un grupo no puede contener una sección. No recortan su contenido ni tienen auto-layout.

Cada página puede tener `status`: `in-progress` (en curso), `review` (para revisar), `done` (completa) o `archived` (archivada). Sin `status`, la página no tiene estado. Desde 1.12, `mode: "whiteboard"` hace que la página se abra en modo Pizarra (sin él, en modo Diseño). Una página llamada solo con guiones (`---`) es un separador en la lista de páginas; no es un tipo aparte.

El estilo de un texto y sus tramos pueden tener `link` (desde 1.11): la dirección de un hipervínculo. Vacío o ausente, sin vínculo; un `link: ""` en un tramo quita en esa parte el vínculo del texto entero.

## Reglas que el JSON Schema no expresa

Un lector correcto también verifica:

1. Los ids son únicos en todo el documento.
2. Los índices de vértices y segmentos de cada red vectorial están dentro de rango.
3. Un hilo de comentarios con `node` tiene `offset` (lo verifica el esquema Zod del SDK).

`parseOblicua` del SDK hace las dos verificaciones y devuelve problemas con código estable (`duplicate-id`, `invalid-reference`) y su ruta.

## Versiones y compatibilidad

- **Versión menor:** solo agrega campos opcionales. Un lector de una versión menor anterior abre el archivo con un aviso (`newer-version`) y **conserva los campos que no conoce** al volver a guardar, sin perder datos.
- **Versión mayor:** rompe la compatibilidad. Un lector rechaza archivos de una versión mayor más nueva (`unsupported-version`) y migra en cadena los de una versión anterior.
- Al guardar se escribe la versión del SDK, salvo que el archivo sea de una versión menor más nueva: en ese caso se conserva la suya.

## Historial de versiones

| Versión | Oblicua Canvas | Agrega                                                                                    |
| ------- | -------------- | ----------------------------------------------------------------------------------------- |
| 1.0     | 0.1.0          | Primera versión estable: formas, vectores, texto con tramos, gradientes, `.ocanvas` (ZIP) |
| 1.1     | 0.2.0          | Rellenos de imagen, efectos, assets en línea en el `.ocanvas.json`                        |
| 1.2     | 0.2.0          | Máscaras (`isMask`, `maskType`) y el nodo `boolean`                                       |
| 1.3     | 0.2.0          | Componentes (`component`), instancias (`instance`), `componentRef` y `overrides`          |
| 1.4     | 0.2.0          | Conjuntos de variantes (`componentSet`) y propiedades de componente                       |
| 1.5     | 0.2.0          | Variables (colecciones, modos, alias), estilos locales y sus vínculos                     |
| 1.6     | 0.2.0          | Auto-layout, `layoutChild`, mínimos y máximos, y constraints                              |
| 1.7     | 0.2.0          | Auto-layout en grilla                                                                     |
| 1.8     | 0.3.0          | Comentarios (`comments`)                                                                  |
| 1.9     | 0.3.0          | Componentes de código (`codeBindings`)                                                    |
| 1.10    | 0.3.0          | Prototipado (`interactions`, `prototypeStart`)                                            |
| 1.11    | —              | Secciones (`section`), estado de página (`status`) y vínculos en el texto (`link`)        |
| 1.12    | —              | Pizarra: modo de la página (`mode`)                                                       |
| 1.13    | —              | Guías de los marcos (`layoutGuides`)                                                      |

Todas las versiones 1.x son compatibles hacia atrás: cada una solo agrega campos opcionales, y su migración solo cambia `formatVersion`.

## Uso desde código

```ts
import { parseOblicuaJson, serializeOblicuaJson } from '@oblicua-canvas/format';

const result = parseOblicuaJson(texto);
if (!result.ok) {
  for (const issue of result.issues) console.error(issue.code, issue.path, issue.message);
} else {
  result.file.document.name = 'Renombrado';
  const salida = serializeOblicuaJson(result.file);
}
```

Los mensajes de los problemas están en español; los códigos son estables y sirven para traducirlos.

Para el `.ocanvas` (ZIP):

```ts
import { readOblicuaAny, writeOblicua } from '@oblicua-canvas/format';

const leido = readOblicuaAny(bytes); // .ocanvas o .ocanvas.json
if (leido.ok) {
  const zip = await writeOblicua(leido.file, { thumbnail: miniaturaPng });
}
```
