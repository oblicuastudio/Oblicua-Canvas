# ADR 0081: Iconify en Recursos y mejor lectura de SVG

- **Estado:** Aceptada
- **Fecha:** 2026-12-15

## Contexto

El equipo pidió recursos completos, "como Iconify". Recursos traía 46 íconos de Lucide. Iconify reúne cientos de colecciones abiertas detrás de una API pública, sin clave y con CORS. No publica un límite de uso: pide no abusar y ofrece alojar una copia propia.

El lector de SVG del editor ignoraba el estilo de los grupos, las transformaciones y los degradados, así que la mayoría de esos íconos entraban mal.

## Decisión

- **Dentro de Recursos → Elementos**, no como plugin: es lo que se busca todo el tiempo. Los íconos propios siguen primero y funcionan sin conexión; debajo aparece "Más íconos", con los filtros Todos, Un color y A color.
- **El editor le pide directo a `api.iconify.design`.** Solo viaja la palabra buscada, sin cuenta ni dirección de la página.
- **Para no abusar:** se espera a que se termine de escribir, se piden 96 resultados (480 con "Ver más"), los dibujos van en un pedido por colección y todo queda en memoria.
- **La búsqueda se traduce.** Iconify busca en inglés: `words.ts` pasa las palabras más usadas del castellano y el portugués.
- **Solo licencias libres para uso comercial** (MIT, ISC, Apache, CC0, CC BY, OFL, BSD, Unlicense). Quedan fuera las no comerciales, GPL y CC BY-SA. El nombre, la colección y la licencia se ven al pasar el cursor, y si pide nombrar al autor, lo dice.
- **El ícono entra como vector editable** de 48 px. Guarda en `pluginData.iconify` su colección, su autor y su licencia. Los de un color toman el que se lee sobre el fondo.
- **Seguridad:** el SVG de afuera se muestra como imagen y nunca se inserta en la página; al lienzo llegan solo sus formas.
- **Lector de SVG** (también vale para pegar cualquier SVG): herencia de los grupos, transformaciones, degradados lineales y radiales, puntas y esquinas del trazo, opacidades, rectángulos redondeados, `rgb()` y nombres de color. Lo que está en `<defs>` ya no se dibuja.

## Consecuencias

- Los íconos con máscaras, filtros, animaciones o texto no aparecen en los resultados: el lienzo no los puede dibujar como vectores.
- Los logos de marcas tienen una licencia libre para el dibujo, pero la marca sigue siendo de su dueño.
- Si el uso crece, conviene alojar una copia de la API de Iconify y cambiar una sola dirección en `iconify.ts`.
- Pendiente: arrastrar el ícono al lienzo y una lista de créditos para exportar.
