# ADR 0074: La Pizarra es un espacio aparte del archivo

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

Con el ADR 0062, elegir **Pizarra** convertía la página que se estaba viendo en una pizarra: el lienzo se ponía claro con las pantallas encima. El equipo la pensó distinto: la Pizarra es del **mismo archivo**, pero es **otro espacio, en blanco**, para diagramas de casos de uso, arquitectura de la información, flujos y lluvias de ideas, como un tablero de FigJam pegado al proyecto.

## Decisión

- **Dos espacios en un archivo:** las páginas de diseño y las de Pizarra (`page.mode = "whiteboard"`, formato 1.12, sin cambios de formato).
- **Elegir Pizarra lleva a sus páginas:** a la última pizarra visitada o, si no, a la primera. Si el archivo no tiene ninguna, se crea "Pizarra 1", en blanco. Ya no se convierte la página de diseño.
- **Diseño, Prototipo y Desarrollo vuelven a la última página de diseño.** Si el archivo solo tiene pizarras (por ejemplo, una plantilla de pizarra), se crea "Página 1".
- **La lista de páginas muestra solo las del espacio de ahora**, y el "+" crea una página de ese espacio ("Pizarra 2", "Página 2").
- Con un enlace de solo ver se puede pasar de un espacio al otro, pero no crear la primera pizarra.
- Se comparte con el mismo enlace, y los comentarios, la presencia y el historial son los del archivo.

## Consecuencias

- Las páginas que el ADR 0062 había convertido quedan como pizarras y aparecen en ese espacio.
- Quien abre un enlace entra por la primera página del archivo; para ir a la Pizarra elige el modo.
- Pendiente para más adelante: llevar pantallas del diseño a la Pizarra (por ejemplo, para un flujo de usuario) y formas propias de casos de uso (el actor, que cambia el formato).
