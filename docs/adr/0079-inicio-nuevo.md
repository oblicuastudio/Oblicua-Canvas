# ADR 0079: Inicio nuevo

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

Después del editor (ADR 0075 a 0078), el equipo armó con ChatGPT el mockup del Inicio: una barra lateral más completa, el buscador arriba, "¿Qué quieres crear hoy?" con tarjetas por tipo de proyecto, Recientes y Plantillas destacadas.

## Decisión

- **Barra lateral:** marca "Oblicua Canvas · by Oblicua Core", Nuevo diseño, **Inicio, Mis archivos, Proyectos, Favoritos, Comunidad y Papelera**; **Proyectos fijados** (los proyectos, con "+"); abajo, **Configuración** y la cuenta.
- **Arriba:** el buscador de **archivos y plantillas** (Ctrl/⌘+K lo enfoca) y el botón **OBLICUA AI** (abre un diseño nuevo con la ventana de OBLICUA AI).
- **"¿Qué quieres crear hoy?"** con **Abrir archivo** y seis tarjetas: Sitio web (1440 × 1024), App móvil (402 × 874), Presentación (1920 × 1080), Redes sociales (1080 × 1350), **Pizarra** (un archivo nuevo que abre en la Pizarra) y **A medida** (pide ancho y alto).
- **Recientes:** los 8 últimos, "Ver todos" (lleva a Mis archivos) y **cuadrícula o lista** (se recuerda).
- **Plantillas destacadas:** las cuatro primeras de la comunidad, con "Explorar comunidad" (la página Comunidad tiene todas, con el filtro Todas · Diseño · Pizarra).
- **Crear desde una idea** (lo que hacía el Inicio anterior) sigue en el buscador: con algo escrito aparecen los resultados y un botón "Crear un diseño con esta idea" (o con el tamaño que se adivina); Enter también crea.
- **Configuración:** una ventana con el idioma (a la vista, son tres) y la cuenta. El idioma sale de la barra lateral.
- **Sin campanita por ahora:** no hay notificaciones todavía.
- Se sacan el banner con cursores animados y los botones de tamaño (los reemplazan las tarjetas).
- Las tarjetas de plantilla ya no tienen `aria-label`: su nombre accesible incluye el texto que se ve (WCAG 2.5.3).

## Consecuencias

- Pendiente: notificaciones (respuestas y menciones en comentarios), fijar o desfijar proyectos (hoy "fijados" son todos) y miniaturas más vistosas para las plantillas.
