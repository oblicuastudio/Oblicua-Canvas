# ADR 0041: Exportación a Roblox (Luau), Unity UI Toolkit y Flutter

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.9 y §9 (H24); sigue al ADR 0040

## Contexto

La arquitectura (§4.9) pide, además de React y HTML, tres destinos sobre la misma representación intermedia:

- **Roblox:** un script de Luau que arma `ScreenGui`/`Frame`/`TextLabel` con `UIListLayout`, `UIGridLayout`, `UIPadding`, `UICorner`, `UIStroke` y `UIGradient`, documentando las pérdidas. Es un nicho con mucha presencia latinoamericana.
- **Unity UI Toolkit:** UXML y USS. USS usa flexbox con Yoga, así que el auto-layout pasa casi igual.
- **Flutter:** widgets de Dart, con `Row`/`Column`/`Wrap`/`Stack`.

También pide verificar que la salida compile cuando hay un compilador gratuito: `luau-analyze` para Roblox.

## Decisión

**La representación intermedia suma datos estructurados.** Además de los estilos en CSS, cada nodo tiene:

- `box`: lugar, tamaño y giro respecto de su padre;
- `inFlow`: si lo acomoda el auto-layout;
- `source`: sus propiedades en el documento.

Los destinos que no son CSS leen de ahí los colores, el layout y la tipografía, sin volver a interpretar cadenas de CSS. Las lecturas comunes van en `code/shared.ts`.

**Roblox** (`exportRoblox`): `<Nombre>.client.luau`, un LocalScript para `StarterPlayerScripts` que crea un `ScreenGui` en la `PlayerGui`.

- **Instancias:**
  - los marcos y las formas son `Frame`, con `Size`, `Position` (si no van en el flujo), `LayoutOrder`, `Rotation`, color y transparencia, y `ClipsDescendants`;
  - los textos son `TextLabel`, con `FontFace` (`Font.fromName` con peso y estilo), tamaño, color, alineaciones, interlineado y `TextWrapped`;
  - las imágenes y los vectores son `ImageLabel` con `rbxassetid://0`, para reemplazar por el asset subido.
- **Modificadores:**
  - `UICorner` (las elipses con `UDim.new(0.5, 0)`);
  - `UIStroke`;
  - `UIGradient`;
  - `UIPadding`;
  - `UIListLayout` (dirección, `Padding`, alineaciones, `Wraps` y `SpaceBetween`) o `UIGridLayout` (celdas del tamaño del primer hijo);
  - `UIFlexItem` para llenar.
- **Las pérdidas quedan anotadas en el script** (`-- Oblicua Canvas: …`): sombras, desenfoques, modos de fusión, más de una pintura, gradientes no lineales, radios por esquina distintos (va el mayor), tramos de texto con otro estilo, vectores e imágenes.
- **Variables:** las propias del script empiezan con guion bajo (`_screen`), que ninguna clase genera. A las palabras reservadas de Luau se les agrega `_`.

**Unity UI Toolkit** (`exportUnity`): `<Nombre>.uxml` con `VisualElement`, `Label` e `Image`, y `<Nombre>.uss`.

- **USS:**
  - flexbox (`flex-direction`, `flex-wrap`, `justify-content`, `align-items`), padding, `flex-grow` y `align-self` para llenar;
  - posición absoluta, `rotate` y `opacity`;
  - color de fondo, borde y radios (por esquina si hace falta), `overflow`;
  - `-unity-font-style`, `-unity-text-align` y `letter-spacing`;
  - las variables en `:root`.
- **Lo que USS no tiene:**
  - `gap`: va como margen de los hijos después del primero;
  - grillas: van como filas que se envuelven.
- **Lo que queda anotado en el USS:** gradientes (va el primer color), sombras, desenfoques, fuentes (se asignan con `-unity-font-definition`) e imágenes o vectores (un sprite en `background-image`).

**Flutter** (`exportFlutter`): `<nombre_en_snake>.dart` con un `StatelessWidget`.

- **Marcos:** `Container` con `BoxDecoration`: color, gradiente lineal, radial o de barrido, imagen (`AssetImage`), `Border.all`, radios (las elipses con `Radius.elliptical`) y `BoxShadow`.
- **Auto-layout:** `Row` o `Column` con `spacing` (Flutter 3.27+) y alineaciones; con `wrap` o grilla, `Wrap`. Llenar el eje principal va con `Expanded`; el otro, con un tamaño infinito que el padre acota.
- **Lo que va en su posición:** un `Stack` con `Positioned`.
- **Textos:** `Text`, o `Text.rich` con un `TextSpan` por tramo.
- **Vectores:** `SvgPicture.string` de `flutter_svg` (MIT), que se importa solo si hace falta.
- **Giro y opacidad:** `Transform.rotate` y `Opacity`.

**Interfaz:** el selector de lenguaje de la sección Código (modo desarrollador) suma Roblox (Luau), Unity (UI Toolkit) y Flutter, con Copiar y Descargar `.zip`.

**Verificación:**

- Esta máquina no tiene `luau-analyze`, `dart` ni Unity, y bajarlos queda pendiente.
- Los tests verifican la estructura: bloques de Lua equilibrados y cada instancia con su padre, XML bien formado y llaves equilibradas en USS, y paréntesis, corchetes y llaves equilibrados en Dart.
- Además, hay expectativas sobre lo que genera cada destino.

## Consecuencias

- Una misma capa sale para la web, para Roblox, para Unity y para Flutter, y cada destino dice qué perdió.
- **Pendiente:** compilar la salida con `luau-analyze` (MIT), `dart analyze` y Unity en CI, cuando haya una máquina o un runner con esas herramientas.
- Roblox necesita subir las imágenes y los vectores como assets: Oblicua Canvas no publica en Roblox, porque necesitaría la cuenta de quien juega.
- Los componentes de código (`codeBindings`) solo se usan en React. En los demás destinos, la instancia va como su caja.

## Alternativas descartadas

- **Interpretar el CSS de la representación intermedia en cada destino:** frágil, y pierde información (por ejemplo, de qué paquete es un componente o cuál es el radio de cada esquina).
- **Roblox con un modelo `.rbxmx` (XML) en lugar de un script:** el script se lee, se versiona y se adapta mejor. Un `.rbxmx` se puede sumar como otro generador.
- **Flutter con posiciones absolutas para todo:** perdería el auto-layout, que es lo que hace que la interfaz se adapte.
