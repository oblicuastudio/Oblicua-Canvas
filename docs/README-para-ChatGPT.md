# Oblicua Canvas: contexto para ChatGPT (diseño visual)

> **Para ChatGPT:** este documento te explica el proyecto para que ayudes con **la parte visual** (interfaz, pantallas, íconos, marca, estados). El código lo escribe **Claude** en el repositorio. Vos proponés cómo se ve y cómo se comporta; la persona del equipo le pasa tu propuesta a Claude y Claude la implementa. Al final hay una plantilla para entregar cada diseño de forma que se pueda programar sin adivinar.

Actualizado al 2026-12-14.

---

## 1. Qué es

**Oblicua Canvas** es un editor de diseño de interfaces **como Figma**, con un modo **Pizarra como FigJam**, hecho por **Oblicua Core** (parte de Oblicua Group). Se usa en el navegador (y hay una prueba de app de escritorio para Windows).

- **Gratis para uso personal.** El código es privado.
- **Local-first:** los archivos se guardan en el dispositivo y funcionan sin conexión. Se pueden compartir con un enlace para editar en tiempo real con otras personas (cursores, selección, comentarios).
- **Formato abierto:** los archivos son `.ocanvas` (un JSON documentado).
- **El lienzo se dibuja con CanvasKit** (el motor de Skia en WebAssembly), no con HTML: todo lo que está _sobre el lienzo_ (formas, textos, selección, guías) lo dibuja el motor; todo lo que está _alrededor_ (barras, paneles, diálogos) es HTML con React.
- **Publicado** en Cloudflare: https://oblicua-canvas.oblicua-canvas-sync-server.workers.dev (podés mirarlo para ver cómo está hoy).
- Idiomas de la interfaz: **español** (el original), **inglés** y **portugués de Brasil**.

### Qué hace hoy

- **Diseño:** marcos, rectángulos, elipses, líneas, polígonos, estrellas, pluma (vectores), texto con estilos por tramo, listas y vínculos, imágenes, efectos (sombras, desenfoques), máscaras, operaciones booleanas, grupos, secciones, guías y reglas.
- **Sistema de diseño:** componentes, instancias, variantes, propiedades de componente, variables (con modos, por ejemplo claro y oscuro) y estilos de color, texto y efectos.
- **Auto-layout** (como el de Figma, con grilla) y constraints.
- **Prototipo:** interacciones, transiciones y vista previa.
- **Desarrollo:** inspección, medidas, CSS y tokens, y exportación a React, HTML + CSS, Flutter, Roblox y Unity.
- **Pizarra** (un espacio aparte del mismo archivo, en blanco, para diagramas de casos de uso, arquitectura de la información y flujos): notas adhesivas, formas con texto, conectores, lapicera y resaltador, sellos y reacciones, plantillas, temporizador, votación y "seguirme" (spotlight).
- **Colaboración:** compartir con enlace (ver o editar, con vencimiento), presencia en vivo, comentarios con hilos, historial de versiones, cuentas propias con archivos en la nube.
- **Extras:** paleta de comandos, buscar y reemplazar, menú contextual, plugins, importar una página web como capas, generación de imágenes con OBLICUA AI.
- **MCP (nuevo):** un agente de IA (como Claude) puede conectarse a un archivo compartido, leerlo y crear o cambiar capas; aparece en vivo con su cursor ("Agente IA (MCP)").

---

## 2. Cómo trabajamos los tres

| Quién                     | Hace                                                                                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **La persona del equipo** | Decide qué se hace y aprueba. Lleva las propuestas de un lado al otro.                                                                                                             |
| **ChatGPT (vos)**         | Dirección visual: pantallas, componentes, estados, íconos, marca, microinteracciones, textos de la interfaz. Entregás especificaciones concretas (medidas en px, tokens, estados). |
| **Claude**                | Programa todo en el repositorio, con pruebas. Avisa si algo del diseño no se puede hacer o cambia el formato de los archivos.                                                      |

Reglas para que tus propuestas se puedan implementar:

1. **Usá los tokens** de la sección 4 (colores, tipografía, espaciado, radios). Si necesitás uno nuevo, proponelo con nombre y valor (`--ob-...`) y decí por qué.
2. **Medidas en px** y en la grilla de 4 px.
3. **Todos los estados:** normal, hover, presionado, elegido, deshabilitado, foco (teclado), cargando, vacío y error, cuando apliquen.
4. **Íconos de [Lucide](https://lucide.dev)** por su nombre (por ejemplo `MousePointer2`, `Frame`, `StickyNote`). Si proponés un ícono propio, entregalo como SVG de 24 × 24, trazo de 2 px, esquinas redondeadas, en `currentColor`.
5. **Textos en español** (tuteo neutro) y, si podés, también en inglés y portugués. Pensá que en otros idiomas el texto puede ser un 30 % más largo.
6. **Comportamiento como Figma / FigJam** salvo que haya una buena razón para otra cosa: el público ya conoce esos atajos y gestos.
7. **Si algo necesita guardar datos nuevos en el archivo** (por ejemplo, una propiedad nueva de una capa), marcalo: los cambios de formato se aprueban aparte.

---

## 3. Principios de diseño

1. **El diseño del usuario es el protagonista.** Interfaz oscura, de croma bajo, para no teñir lo que se diseña. El violeta de la marca aparece poco y con intención.
2. **Parte de una suite.** Comparte el negro violáceo y el violeta magenta de Oblicua Group. El gradiente arcoíris de Oblicua Core se usa solo en momentos de marca (logo, botón de IA, detalles mínimos).
3. **Cómodo y limpio.** Poco ruido, aire suficiente, jerarquía clara.
4. **Sin desplegables para pocas opciones.** Si son 2 a 6 opciones, van **a la vista como íconos o botones** (por ejemplo, alineación de texto, tipo de lista, forma de una nota). Los menús desplegables quedan para listas largas (fuentes, variables).
5. **Accesible.** Texto con contraste ≥ 4,5:1 en todas las superficies; bordes de controles ≥ 3:1; foco siempre visible; todo usable con teclado; respeta "reducir movimiento".
6. **Identidad propia.** Se parece a Figma en el comportamiento, no en la copia visual: tipografía, color e íconos propios.

---

## 4. Sistema de diseño (valores reales)

Los valores viven en `packages/ui/src/styles/tokens.css`. Tema oscuro (el claro está pendiente).

### Color

| Token                 | Valor                    | Uso                                                                             |
| --------------------- | ------------------------ | ------------------------------------------------------------------------------- |
| `--ob-bg`             | `#0e0b13`                | Fondo base (negro violáceo)                                                     |
| `--ob-surface-1`      | `#15111b`                | Paneles, barras                                                                 |
| `--ob-surface-2`      | `#1e1926`                | Controles, hover                                                                |
| `--ob-surface-3`      | `#2a2335`                | Presionado, tooltips                                                            |
| `--ob-canvas`         | `#1a1820`                | Lienzo en Diseño (casi neutro)                                                  |
| `--ob-canvas-dot`     | `#2c2833`                | Puntos de la grilla del lienzo                                                  |
| `--ob-border-subtle`  | `#262030`                | Bordes suaves                                                                   |
| `--ob-border`         | `#3a3146`                | Bordes                                                                          |
| `--ob-hairline`       | `rgb(255 255 255 / .06)` | Separadores dentro de un panel                                                  |
| `--ob-border-control` | `#7d7090`                | Borde de controles (≥ 3:1)                                                      |
| `--ob-text-1`         | `#f3eff7`                | Texto principal                                                                 |
| `--ob-text-2`         | `#b9afc6`                | Texto secundario                                                                |
| `--ob-text-3`         | `#968ba3`                | Texto terciario                                                                 |
| `--ob-accent`         | `#8b2cf5`                | Violeta de marca: rellenos con texto blanco                                     |
| `--ob-accent-hover`   | `#9b45f7`                | Hover del acento                                                                |
| `--ob-accent-text`    | `#d49bff`                | Texto y trazos de acento sobre oscuro                                           |
| `--ob-accent-soft`    | `rgb(139 44 245 / .18)`  | Fondo de lo elegido (un tinte, no una franja)                                   |
| `--ob-accent-faint`   | `rgb(139 44 245 / .10)`  | Tinte más suave                                                                 |
| `--ob-focus`          | `#d08cff`                | Anillo de foco                                                                  |
| `--ob-danger`         | `#ff6b86`                | Error, borrar                                                                   |
| `--ob-success`        | `#3ddc97`                | Éxito, conectado                                                                |
| `--ob-warning`        | `#ffc24b`                | Aviso                                                                           |
| `--ob-hover`          | `rgb(255 255 255 / .05)` | Hover sobre superficies oscuras (sin teñir)                                     |
| `--ob-pressed`        | `rgb(255 255 255 / .08)` | Presionado                                                                      |
| `--ob-core-gradient`  | cónico, arcoíris         | Solo marca: rojo → naranja → amarillo → verde → cian → azul → violeta → magenta |

La **Pizarra** usa un lienzo claro (casi blanco, `#F6F5F8` aprox.) y secciones blancas; la interfaz alrededor sigue oscura.

### Tipografía

| Rol      | Familia                       | Notas                           |
| -------- | ----------------------------- | ------------------------------- |
| Interfaz | **Manrope** (variable)        | Cifras tabulares en los paneles |
| Marca    | **Montserrat** (variable)     | Títulos de marca, el logotipo   |
| Código   | **JetBrains Mono** (variable) | Modo Desarrollo, comandos       |

Escala: **12 px** (`--ob-text-xs`), **13 px** (`--ob-text-sm`, texto de paneles), **14 px** (`--ob-text-md`, menús, controles y pestañas), **16 px** (`--ob-text-lg`). Las fuentes van incluidas en la app (funciona sin conexión).

### Espacio, forma, sombra y movimiento

- Espaciado base 4 px: 4, 8, 12, 16, 24 (`--ob-space-1` … `--ob-space-6`).
- Radios: 4 px (teclas, opciones chicas), 6 px (controles), 12 px (paneles flotantes y diálogos).
- Medidas del editor: barra superior 64 px, paneles laterales 272 px (tarjetas flotantes con 12 px de margen), barra de herramientas de abajo 52 px.
- Sombras: `--ob-shadow-popover` (menús, popovers) y `--ob-shadow-dialog` (diálogos), ambas con un borde de 1 px blanco muy tenue.
- Movimiento: 120 ms (rápido) y 180 ms (base), curva `cubic-bezier(0.2, 0.8, 0.2, 1)`. Con "reducir movimiento", las animaciones rápidas se apagan.

### Componentes de base

En `packages/ui`: `Button` (variantes `primary`, `secondary`, `ghost`), `Select`, `Panel`, `ToolRail`, `Kbd` (tecla de atajo), `EmptyState`. Los controles accesibles vienen de **React Aria Components** (botones, grupos de opciones, diálogos, menús, popovers).

---

## 5. Mapa de la interfaz

### Inicio (`apps/web/src/home/`, ADR 0079, según el mockup del equipo)

- **Barra lateral:** marca, **Nuevo diseño**, Inicio, Mis archivos, Proyectos, Favoritos, Comunidad, Papelera, **Proyectos fijados**, Configuración y la cuenta.
- **Arriba:** buscador de archivos y plantillas (Ctrl/⌘+K; con algo escrito ofrece crear un diseño con esa idea) y el botón **OBLICUA AI**.
- **"¿Qué quieres crear hoy?"** con Abrir archivo y seis tarjetas: Sitio web, App móvil, Presentación, Redes sociales, Pizarra y A medida.
- **Recientes** (cuadrícula o lista, "Ver todos") y **Plantillas destacadas** ("Explorar comunidad").
- Pendiente: notificaciones (la campanita del mockup), fijar proyectos y miniaturas más vistosas para las plantillas.

### Editor (estructura del ADR 0075, 2026-12-14)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ [logo] Nombre ▾      [ Diseño | Prototipo | Desarrollo | Pizarra ]   avatares ▶ [Compartir] │
├────────────┬───────────────────────────────────────────────┬───────────────┤
│ Capas      │                                               │ Diseño│Variables │
│ Páginas    │                  LIENZO                       │ (propiedades  │
│ árbol de   │           (dibujado por CanvasKit)            │  de lo        │
│ capas      │                                               │  elegido)     │
│            │        [ herramientas · IA · 75 % ]                │               │
└────────────┴───────────────────────────────────────────────┴───────────────┘
  Guardado
```

- **Arriba a la izquierda:** logo y el menú principal (Archivo, Ver, Plugins, idioma…) junto al nombre del archivo.
- **Arriba al centro:** los **modos como pestañas** (Diseño, Prototipo, Desarrollo, Pizarra). La Pizarra es otro espacio del mismo archivo (ADR 0074).
- **Arriba a la derecha:** herramientas de la sesión (en la Pizarra), avatares, Presentar y **Compartir** (botón violeta).
- **Abajo al centro, la barra de herramientas** (`apps/web/src/App.tsx`): Mover, Marco, Sección, un botón de Formas con la última usada, Pluma, Texto, Mano, Comentar y **OBLICUA AI** (ícono con el gradiente de marca). En la Pizarra cambian (Nota, Forma con texto, Conector, Lapicera, Sello…). **Encima de la barra**, cuando corresponde, una tira de opciones a la vista (formas, colores y grosores, sellos).
- **El zoom** es solo el porcentaje, al final de la barra de abajo (abre un menú con acercar, alejar, 100 % y ver todo; ADR 0077); **abajo a la izquierda, el aviso de guardado**.
- **Panel izquierdo** con pestañas **Capas** (`panels/LayersPanel.tsx`, `PagesList.tsx`: páginas y árbol de capas) y **Recursos** (`resources/ResourcesPanel.tsx`: Elementos con formas e íconos, Texto, Subidos, Marca e IA; las fotos de stock están pendientes).
- **Panel derecho** (`panels/properties/`), con pestañas **Diseño** y **Variables** (`panels/VariablesTab.tsx`): secciones según lo elegido (transformación, capa, auto-layout, relleno, trazo, efectos, texto, componente, exportar, prototipo…). En Desarrollo, inspección y código (`devmode/`).
- **Sobre el lienzo (dibujado por el motor):** selección con manijas, guías inteligentes y medidas, cursores y selección de otras personas, comentarios, y en la Pizarra la **barra contextual** flotante sobre la nota o forma elegida (color, forma, relleno), los "+" para crear otra conectada, votos y sellos.
- **Diálogos:** Compartir (enlace y "Conectar un agente (MCP)"), atajos, variables, versiones, cuenta, plugins, paleta de comandos, buscar y reemplazar.
- **Estilos:** casi todo está en `apps/web/src/app.css` (≈ 4200 líneas, CSS común con los tokens), más `home/home.css` y `whiteboard/whiteboard.css`.

---

## 6. Límites técnicos que afectan al diseño

- **Lo que está sobre el lienzo no es HTML.** Se puede dibujar casi cualquier cosa, pero no usa CSS: pasá colores, grosores y tamaños exactos.
- **Emojis y símbolos raros no se ven en el lienzo** (salen como un cuadrado rayado, porque el motor solo tiene las fuentes del documento). Por eso los sellos de la Pizarra son íconos vectoriales, no emojis. En la interfaz HTML los emojis sí andan.
- **Ventanas angostas:** con unos 800 px de ancho la barra superior ya no entra entera (sobre todo en la Pizarra). Hace falta una solución visual (ver pendientes).
- **Tres idiomas:** los textos no pueden estar dibujados dentro de imágenes; tienen que ser texto.
- **Sin conexión:** nada de fuentes o imágenes de un CDN para la interfaz; todo va dentro de la app.
- **Íconos:** hoy Lucide (licencia ISC). Íconos propios: bienvenidos, en SVG.

---

## 7. Dónde más sirve tu ayuda (pendientes visuales)

1. **Logo en SVG.** Hoy es un recorte PNG del ícono de Oblicua Core; hace falta el vectorial, nítido en cualquier tamaño, más el favicon y el ícono de la app de escritorio.
2. **Iconografía propia** para las herramientas (Mover, Marco, Sección, Pluma, Nota, Conector, Sello…), coherente con la marca.
3. **Tema claro** completo (los tokens están preparados para un segundo tema).
4. **Ventanas angostas:** con la barra abajo ya entra mejor; falta definir qué pasa por debajo de unos 1000 px (los paneles ocupan casi todo).
5. **Dirección visual actualizada:** `docs/identidad-visual.md` todavía habla de un riel vertical de herramientas a la izquierda; desde el 2026-12-14 las herramientas van abajo y los modos arriba (ADR 0075). Hay que reescribirla.
6. **Panel de Recursos:** ya está (ADR 0076); con miles de íconos de Iconify (ADR 0081); la IA gratis (textos e imágenes, ADR 0082) ya está en la ventana de OBLICUA AI; falta Fotos y poder arrastrar los recursos al lienzo.
7. **Diálogo de Compartir:** hoy usa dos desplegables (permiso y vencimiento), contra el principio de "sin desplegables". Proponer una versión con opciones a la vista, y que la sección "Conectar un agente (MCP)" se entienda para alguien que no sabe qué es un MCP.
8. **Primera vez (onboarding)** y **estados vacíos** (archivo vacío, sin comentarios, sin componentes, sin resultados).
9. **Presencia del agente de IA:** cómo se ve un agente trabajando en el archivo (hoy es un cursor violeta con la etiqueta "Agente IA (MCP)") y cómo se distingue de una persona.
10. **Plantillas de la comunidad:** más plantillas de Diseño y de Pizarra, y sus miniaturas.
11. **Pizarra:** pulido de la barra contextual, de las notas y de los conectores (el codo todavía no esquiva otros objetos).

---

## 8. Cómo entregarle un diseño a Claude

Copiá esta plantilla y completala por cada propuesta:

```markdown
## Propuesta: <nombre corto>

**Dónde:** <pantalla y zona; por ejemplo "Editor › barra superior" o "Inicio › tarjetas">
**Problema que resuelve:** <una o dos frases>

**Cómo se ve:**

- Medidas: <ancho, alto, márgenes, separaciones en px>
- Colores: <tokens, por ejemplo --ob-surface-2; o valores nuevos con nombre propuesto>
- Tipografía: <token de tamaño y peso>
- Íconos: <nombres de Lucide o SVG adjunto>
- Imagen de referencia: <mockup o boceto, si hay>

**Estados:** normal / hover / presionado / elegido / deshabilitado / foco / vacío / error / cargando

**Comportamiento:** <qué pasa al hacer clic, con el teclado, al arrastrar; atajos; animación (duración y curva)>

**Textos:** <es / en / pt-BR>

**Accesibilidad:** <nombre para lectores de pantalla, orden de foco, contraste>

**¿Guarda datos nuevos en el archivo?:** sí / no
```

---

## 9. Palabras del proyecto

| Término                | Qué es                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------ |
| Marco (frame)          | Contenedor rectangular; puede tener auto-layout. Las pantallas son marcos.           |
| Sección                | Zona grande para ordenar el lienzo (como en Figma).                                  |
| Auto-layout            | Acomoda los hijos solos, en fila, columna o grilla, con separación y márgenes.       |
| Componente / instancia | Pieza reutilizable y sus copias, que se actualizan juntas.                           |
| Variable               | Valor con nombre (color, número, texto) que puede cambiar por modo (claro / oscuro). |
| Modo del editor        | Diseño, Prototipo, Desarrollo o Pizarra.                                             |
| Sala                   | Un archivo compartido en el servidor, donde se editan juntos en vivo.                |
| Enlace                 | La forma de compartir: "Puede ver" o "Puede editar", con vencimiento opcional.       |
| Presencia              | Los cursores, nombres y selección de quienes están en el archivo.                    |
| MCP                    | Protocolo para que un agente de IA lea y edite el archivo desde afuera del editor.   |
| OBLICUA AI             | El servicio de generación de imágenes (y más) de Oblicua, integrado en el editor.    |
