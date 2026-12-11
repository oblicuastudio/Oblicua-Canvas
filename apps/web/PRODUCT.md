# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Diseñadores y creadores (confirmado 2026-12-11): gente que hoy usa Figma o Canva para diseñar apps, webs, posts y presentaciones, sola o en equipos chicos, y quiere una herramienta gratis para uso personal y en español primero (también portugués de Brasil e inglés).

## Product Purpose

Oblicua Canvas es el editor de diseño de la suite OBLICUA: un lienzo vectorial con componentes, variables, auto-layout, prototipos, colaboración en tiempo real, comentarios, modo desarrollador con exportación a código, plugins e importación de páginas web. El Inicio es donde se retoman los archivos y se empieza uno nuevo.

## Positioning

- Trabaja sin conexión de verdad (Loro) y el archivo es del usuario (`.ocanvas`, formato abierto).
- Exporta a destinos que Figma no tiene: Roblox, Unity y Flutter, además de React y HTML.
- Importa una página web como capas editables sin plugin pago.
- Español primero y gratis para uso personal.
- Parte de la familia OBLICUA, junto a OBLICUA AI (generación de imágenes, video, audio y 3D).

## Operating Context

- Se usa en el navegador (publicado en Cloudflare) y en local; cuenta propia de Oblicua Canvas con mail y contraseña; los archivos están en la nube y en el navegador.
- El Inicio lista los archivos (del navegador y de la cuenta), plantillas de la comunidad, una caja para escribir una idea y tamaños para empezar.

## Capabilities and Constraints

- React + Vite, componentes de react-aria, íconos Lucide, tokens `--ob-*` en `packages/ui`.
- Textos con Lingui (es fuente; en y pt-BR completos).
- Pocas opciones se muestran como botones con íconos, no como desplegables.
- El comportamiento del editor sigue a Figma.

## Brand Commitments

- Nombre: Oblicua Canvas, de Oblicua Core / Oblicua Studio.
- Oblicua Canvas tiene **personalidad propia**: no copia el look de OBLICUA AI (decidido 2026-12-11, después de probar un Inicio idéntico al de OBLICUA AI y rechazarlo).
- Las apps de Oblicua son oscuras (solo Oblicua Academy es clara): Canvas también.
- El Inicio es oscuro, alegre y simple, con Canva como referencia de orden, y su sello propio es lo oblicuo ("Oblicua" = inclinada): banner con borde diagonal y luz inclinada con los colores de Oblicua Core, baldosas inclinadas para empezar (decidido 2026-12-11).

## Evidence on Hand

- Plantillas reales de la comunidad en `apps/web/src/home/templates.ts`.
- No hay testimonios, cifras de usuarios ni prensa: no inventarlos.

## Product Principles

1. Retomar el trabajo es lo primero: los archivos mandan en el Inicio.
2. Empezar algo nuevo tiene que llevar un clic.
3. Canvas se siente una herramienta para diseñar desde el primer segundo, con su propia personalidad dentro de la familia OBLICUA.
4. Gratis, en español y sin sorpresas.
