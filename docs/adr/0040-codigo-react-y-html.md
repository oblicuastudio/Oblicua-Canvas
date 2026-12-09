# ADR 0040: Representación intermedia de interfaz y exportación a React y HTML + CSS (formato 1.9)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.9 y §9 (H23); sigue al ADR 0039

## Contexto

La arquitectura (§4.9) pide pasar del diseño al código a través de una **representación intermedia de interfaz**: un árbol semántico con el layout, los estilos resueltos y las referencias a variables y a componentes. Sobre ella trabajan generadores puros:

- React y HTML + CSS en H23;
- Roblox, Unity y Flutter en H24.

También pide `codeBindings`, para que un componente del diseño se exporte como el componente real del repositorio ("diseño = código"), y que la salida se verifique con un compilador gratuito.

H22 dejó `nodeCss`, el CSS de una capa sola.

## Decisión

**Representación intermedia** (`buildUi` en `@oblicua-canvas/export/code`). Un árbol de `UiNode` con:

- **Clase:** el nombre de la capa en camelCase sin acentos, única en el árbol ("Botón principal" pasa a `botonPrincipal`).
- **Elemento:** `div`, `text`, `svg`, `img` o `component`.
- **Estilos:** salen de `nodeCss`. La raíz no lleva posición. Un contenedor con hijos absolutos suma `position: relative`.
- **Texto:** en tramos. Cada tramo con estilo propio tiene su clase y solo lo que cambia. El texto conserva los saltos de línea (`white-space: pre-wrap`).
- **SVG** para lo que CSS no dibuja: vectores (sus regiones con su regla de relleno, y el contorno como trazo), polígonos, estrellas, líneas y booleanas.
  - Las booleanas usan las PathOps de CanvasKit si están cargadas; si no, juntan los operandos.
  - Las pinturas del SVG reemplazan `background`, `border` y `outline`.
- **Grupos:** una caja del tamaño de sus hijos, que se ubican respecto de ella.
- **Lo que no va:** las capas ocultas y las máscaras.
- **Imágenes:** los rellenos de imagen apuntan a `assets/<clave>.<ext>`, y el árbol lista las imágenes que usa.
- **Variables:** las que usa el árbol se juntan para el bloque `:root`.

**Generadores** (funciones puras que devuelven archivos de texto):

- **HTML + CSS:** `index.html` con el marcado escapado y `styles.css` con las variables y una regla por clase. Un componente de código queda como un `div` con `data-component`.
- **React:** `<Nombre>.tsx` con un componente de función y `<Nombre>.module.css` (CSS Modules, `styles.clase`).
  - Los textos van como literales de JavaScript (`{"…"}`), así que `<`, `>` y llaves no rompen el JSX.
  - Los componentes de código se importan agrupados por paquete.
- **`zipCode`** junta los archivos y las imágenes en un `.zip` (fflate, MIT, que el formato ya usaba).
- **La salida compila:** los tests parsean el TSX generado con el parser de Rolldown (oxc), el mismo de Vite. TypeScript 7, el que usa el proyecto, ya no tiene API de JavaScript.

**`codeBindings` (formato 1.9)** en `component` y `componentSet`:

- Tiene `package`, `export` (un identificador de JavaScript) y, opcionalmente, `props` para renombrar props.
- Una instancia de un componente vinculado se exporta a React como `<Export … />`. Sus props salen de:
  - los valores de variante (del nombre de la variante);
  - las propiedades `boolean` y `text` de la instancia (o su valor por defecto).
- Los nombres van en camelCase, salvo los que `props` cambia. Las propiedades de intercambio de instancia no van.
- Una variante usa los del conjunto.
- Se editan en el panel del componente, en la sección "Código", con Paquete y Export. Se guardan cuando están los dos y el nombre es válido; vacíos los dos, se quitan.

**Interfaz (en el modo desarrollador):** la sección "Código" del panel Inspeccionar elige el lenguaje:

- **CSS:** el de la capa sola, como en H22.
- **HTML + CSS** o **React:** la capa con todo lo que tiene adentro, con el archivo principal y su CSS.

Tiene Copiar y Descargar `.zip` (con las imágenes del documento). Los generadores se cargan con `import()` al elegirlos: no suman a la carga inicial.

## Consecuencias

- De cualquier capa sale un componente de React o una página HTML que se puede pegar en un proyecto. Los componentes vinculados usan los del repositorio.
- H24 escribe sus generadores (Roblox, Unity, Flutter) sobre la misma representación intermedia.
- Lo que queda aproximado:
  - lo que ya aproximaba `nodeCss` (H22);
  - las máscaras, que no se exportan;
  - las capas giradas dentro de grupos;
  - el layout sin auto-layout, que queda en posiciones absolutas, como en Figma.
- Tailwind (opcional en la arquitectura) no está: CSS Modules alcanza para empezar y se puede sumar otro generador.

## Alternativas descartadas

- **Generar el código directo del documento, sin representación intermedia:** cada destino repetiría la traducción del layout, los textos y las formas.
- **Estilos en línea (`style={{…}}`) en React:** el CSS Module es lo que se escribe a mano y separa el marcado de los estilos.
- **Verificar con `tsc`:** TypeScript 7 no tiene API de JavaScript y correr el binario en cada test es lento. El parser de Rolldown valida la sintaxis TSX. Los tipos de React quedan del lado de quien usa el código.
