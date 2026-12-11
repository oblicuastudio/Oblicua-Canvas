# Design

El sistema de diseño de Oblicua Canvas vive en `packages/ui/src/styles/tokens.css` (tokens `--ob-*`, oscuro). Este documento registra el **Inicio** (`src/home/home.css`), rehecho el 2026-12-11.

## Inicio: oscuro y simple, con un solo momento llamativo

- **Oscuro**, como el resto de las apps de Oblicua (solo Oblicua Academy es clara).
- **Simple y coherente:** costado, botones, tarjetas y pie usan el mismo estilo sobrio, sin adornos de color. El equipo pidió que todo coincida y que los botones sean lo más simples posible.
- **Lo único llamativo es la parte de arriba:** sin marco, fundida con el fondo negro. Lleva una grilla fina de 56 px que se desvanece hacia los bordes, una linterna violeta que enciende la grilla donde pasa el puntero y seis cursores de colores (Diseño, Producto, Dev, Marketing, Contenido e Ilustración) que la recorren como en la colaboración del editor. Los cursores son ilustrativos: no son personas, no se enfocan ni reciben clics.

### Estructura

1. **Costado:** el símbolo de Oblicua en blanco (sin el fondo de colores; Canvas todavía no tiene logo propio) y "Oblicua **Canvas**"; el botón "Nuevo diseño"; la navegación Inicio, Tus archivos (con la cantidad), Comunidad y Abrir un archivo; abajo, la cuenta y el idioma. En el celular el costado se oculta y aparecen Importar y Nuevo diseño arriba.
2. El titular "¿Qué vamos a diseñar hoy?", una bajada que explica la caja, y la caja blanca, que hace dos cosas: busca (filtra archivos y plantillas mientras se escribe) y, con Enter o "Crear diseño", empieza un diseño nuevo con esa idea. El botón está apagado (lila claro) hasta que hay algo escrito; entonces se enciende en violeta y aparece la tecla Enter.
3. "O empieza con un tamaño" y una fila de botones simples, con ícono y nombre: En blanco, Celular, Escritorio, Presentación, Publicación y Abrir.
4. Tus archivos y Comunidad, en tarjetas oscuras. En las plantillas, al pasar el puntero, aparece "Usar plantilla".
5. Un pie con "gratis para uso personal".

### Color y tipografía

- Tokens del editor: fondo `--ob-bg`, superficies `--ob-surface-1/2`, bordes `--ob-border-subtle` y `--ob-border`, textos `--ob-text-1/2/3`, acento violeta `--ob-accent` (`#8b2cf5`).
- Los colores de Oblicua Core aparecen solo en los cursores.
- Titulares en `--ob-font-brand` (Montserrat Variable, 750–800). Interfaz en `--ob-font-ui` (Manrope Variable).

### Formas y movimiento

- Radios: tarjetas y caja 16 px, botones 10 px.
- Sombras suaves con desplazamiento.
- Se mueven solos solo los cursores, y solo mientras se ven. El resto son transiciones cortas de 160 a 200 ms.
- Con movimiento reducido, los cursores quedan quietos y no hay transiciones.
