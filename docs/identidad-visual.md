# Oblicua Canvas: dirección visual

Versión 0.1 (hito H0). Fuente de verdad de los valores: [`packages/ui/src/styles/tokens.css`](../packages/ui/src/styles/tokens.css).

## Principios

1. **El diseño del usuario es el protagonista.** La interfaz es oscura y de croma bajo para no teñir lo que se diseña. El color de marca aparece poco y con intención.
2. **Parte de una suite.** Oblicua Canvas es el primer producto de Oblicua Core. Comparte el negro violáceo y el violeta magenta de Oblicua Group, y usa el gradiente de Oblicua Core solo en momentos de marca.
3. **Identidad propia, no una copia.** Herramientas en un riel vertical a la izquierda (tradición de las suites creativas), no en una barra flotante inferior. Tipografía, color e iconografía propios.
4. **Accesible por defecto.** Todo texto cumple 4,5:1 de contraste sobre todas las superficies; los límites de controles, 3:1. Foco siempre visible.

## Color

| Token                 | Valor     | Uso                                           |
| --------------------- | --------- | --------------------------------------------- |
| `--ob-bg`             | `#0e0b13` | Fondo base (negro violáceo de la marca)       |
| `--ob-surface-1`      | `#15111b` | Paneles, barra superior y de estado           |
| `--ob-surface-2`      | `#1e1926` | Hover, controles                              |
| `--ob-surface-3`      | `#2a2335` | Presionado, tooltips                          |
| `--ob-canvas`         | `#1a1820` | Fondo del lienzo (casi neutro)                |
| `--ob-text-1`         | `#f3eff7` | Texto principal (≥ 13:1)                      |
| `--ob-text-2`         | `#b9afc6` | Texto secundario (≥ 7:1)                      |
| `--ob-text-3`         | `#968ba3` | Texto terciario (≥ 4,6:1)                     |
| `--ob-border-control` | `#7d7090` | Borde de controles (≥ 3,3:1)                  |
| `--ob-accent`         | `#8b2cf5` | Rellenos de acento con texto blanco (5,6:1)   |
| `--ob-accent-text`    | `#d49bff` | Texto y trazos de acento sobre oscuro (≥ 7:1) |
| `--ob-focus`          | `#d08cff` | Anillo de foco (≥ 6:1)                        |

**Gradiente de Oblicua Core** (`--ob-core-gradient`): rojo → naranja → amarillo → verde → cian → azul → violeta → magenta, tomado del ícono de la marca. Aparece solo en tres lugares: el filete superior de la barra, la marca de la herramienta activa y el logo.

## Tipografía

| Rol      | Familia                            | Por qué                                                                                                                                 |
| -------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Interfaz | **Manrope** (variable, OFL)        | Geométrica y legible en tamaños chicos, con cifras tabulares para los paneles de propiedades. Evita Inter, que se asocia a otro editor. |
| Marca    | **Montserrat** (variable, OFL)     | Acompaña la tipografía del logotipo de Oblicua Group.                                                                                   |
| Código   | **JetBrains Mono** (variable, OFL) | Para el modo desarrollador y la exportación de código.                                                                                  |

Las fuentes vienen en el paquete y no dependen de un CDN: la app funciona offline.

Escala: 11 / 12 / 13 / 15 px. El texto de paneles va en 12 px, y menús y controles en 13 px.

## Forma y espacio

- Base de espaciado de 4 px.
- Radios: 4 px (teclas, opciones), 6 px (controles), 10 px (paneles flotantes).
- Medidas del editor: barra superior de 44 px, riel de 48 px, paneles de 248 px, barra de estado de 26 px.

## Voz y tono

- **Español neutro latinoamericano con tuteo** ("Selecciona una capa"), para todo el público hispanohablante. El portugués es de Brasil.
- Frases cortas, con verbos. Sin jerga técnica en la interfaz.
- Nombres de herramientas en español (Mover, Marco, Rectángulo, Elipse, Pluma, Texto, Mano) con los atajos estándar de la industria.
- Los nombres de idioma se muestran en su propio idioma (Español, Português, English).

## Pendientes

- **Logo vectorial.** El logo actual es un recorte del ícono de Oblicua Core (`apps/web/public/oblicua-core-*.png`). Hace falta el SVG original de la marca para usarlo nítido en cualquier tamaño.
- **Iconografía propia.** Por ahora se usa Lucide (ISC). Los íconos propios de herramientas son un trabajo de la Fase 2.
- **Tema claro.** Los tokens están preparados para un segundo tema; se diseña cuando lleguen variables y modos (H15).
