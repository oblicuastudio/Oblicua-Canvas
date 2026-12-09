# ADR 0039: Modo desarrollador: inspección, medidas, CSS y tokens, assets

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.9 y §9 (H22); prepara H23

## Contexto

H22 suma el equivalente del Dev Mode de Figma, para quien implementa un diseño:

- ver las medidas y los colores de una capa, con sus variables;
- copiar su CSS;
- medir distancias entre capas;
- exportar assets.

Además, H19 dejó a quien solo puede ver con el panel de propiedades deshabilitado, sin forma de inspeccionar ni de exportar. Hacía falta decidir:

- dónde se genera el CSS;
- cómo se representan las variables;
- cómo se mide;
- qué pasa con la edición mientras se inspecciona.

## Decisión

**CSS en `@oblicua-canvas/export/css`** (`nodeCss`, `cssText`, `tokensCss`), una función pura del documento. Es la base de los generadores de código de H23.

- **Medidas y posición:**
  - `width` y `height`, salvo en el eje en el que la capa llena su auto-layout (`flex: 1 0 0` o `align-self: stretch`);
  - `position: absolute` con `left` y `top` fuera del flujo, menos en las capas de primer nivel;
  - `transform: rotate()` si está girada.
- **Auto-layout:** `display: flex` con dirección, `flex-wrap`, alineaciones, `gap` y `padding` en su forma corta. La grilla, con `display: grid` y sus pistas.
- **Pinturas:**
  - `background` con todas las pinturas visibles, en el orden de CSS (la de arriba primero);
  - los gradientes lineales con su ángulo calculado desde el `transform` del gradiente; los radiales y angulares, aproximados;
  - en los textos, `color`.
- **Trazos:** el de adentro como `border`; el centrado o de afuera como `outline` (no cambia el tamaño, como en Figma); con rayas, `dashed`.
- **Forma y efectos:**
  - `border-radius` (las elipses, `50%`);
  - `opacity` y `mix-blend-mode`;
  - `box-shadow` con las sombras (las interiores con `inset`);
  - `filter: blur()` y `backdrop-filter: blur()` con radio / 2 (la misma sigma que el lienzo);
  - `overflow: hidden` en los marcos que recortan.
- **Tipografía:** familia, tamaño, estilo, peso, interlineado (`normal`, px o %), espaciado (px o em), alineación, decoración y mayúsculas.
- **Tokens:** si una propiedad está vinculada a una variable, el valor es `var(--nombre, valor)`.
  - El nombre sale del de la variable: "Color/Primario" pasa a `--color-primario`, sin acentos.
  - El valor se resuelve en el modo que corresponde a la capa, siguiendo alias.
  - Las variables usadas se listan aparte y se copian como un bloque `:root`.
- Colores en `#rrggbb`, o `rgba()` si tienen transparencia. Números con hasta dos decimales.

**Medidas** (`measureBetween`, pura y probada):

- Si una capa contiene a la otra, se mide de cada borde de la de adentro al de afuera.
- Si no, se mide el espacio entre las dos en cada eje en el que no se superponen, por el centro del tramo que comparten.
- Se mide hasta la capa visible más profunda bajo el puntero.
- Se ven en el modo desarrollador y, en el de diseño, con Alt apretado (como en Figma).
- Son interfaz: van en el DOM encima del lienzo, con un rosa con contraste de 7:1 para el texto blanco.

**Modo desarrollador** (Mayús+D, o el botón "Desarrollo" de la barra superior):

- **El lienzo queda en solo lectura,** con el mismo mecanismo que un enlace para ver (`Session.setReadOnly` y las herramientas Mover, Mano y Comentar). Al salir, vuelve el permiso de la sala.
- **Se puede comentar,** como en el Dev Mode de Figma.
- **El panel derecho pasa a Inspeccionar:**
  - nombre y tipo;
  - medidas;
  - colores, con el nombre de su variable, que se copian con un clic;
  - tipografía;
  - el CSS y sus variables, con Copiar;
  - **exportar rápido** (PNG 1× y 2×, SVG y PDF) sin tocar la configuración de exportación de la capa.
- **Quien solo ve también lo usa:** puede inspeccionar y exportar. Así se cierra el pendiente de H19.

## Consecuencias

- Quien implementa tiene medidas, colores, CSS y assets sin pedirlos, y quien solo ve puede exportar.
- El CSS es de una capa sola: el HTML con sus hijos (y React) llega en H23, sobre la representación intermedia, reutilizando estas traducciones.
- Hay aproximaciones conocidas:
  - los gradientes angulares y en diamante;
  - el largo de los gradientes lineales;
  - la posición de las capas giradas (CSS gira desde el centro);
  - las imágenes, que van como `url("imagen.png")` para reemplazar.
- El modo desarrollador es de cada pestaña, no del documento: no se sincroniza.

## Alternativas descartadas

- **Generar el CSS en la interfaz:** H23 lo necesita sin interfaz, y como función pura se prueba sola.
- **Medidas dibujadas con CanvasKit:** obligaría a redibujar el lienzo con cada movimiento del puntero. El DOM encima es más barato, como en la presencia.
- **Dejar editar en el modo desarrollador:** Figma lo separa a propósito; inspeccionar sin miedo a mover algo sin querer es parte del modo.
