# ADR 0034: Grilla y exportación PDF (formato 1.7)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.7, §4.9 y §9 (H17); amplía ADR 0026 y 0033

## Contexto

H17 suma dos cosas:

- **Grilla:** el auto-layout en grilla de los editores actuales.
- **Exportación PDF:** la arquitectura (§4.9) eligió pdf-lib (MIT), con traducción propia de paths, pinturas y fuentes. También advirtió que pdf-lib no saca versiones desde 2022 (1.17.1) y pidió evaluar un fork mantenido.

## Decisión

**Grilla (formato 1.7):**

- `layout.mode` acepta `grid`, con `columns` y `rows`. Cada pista es px, `auto` o `Nfr`.
- `gap` separa las columnas y `counterGap` las filas.
- Cada hijo dice su lugar con `layoutChild.gridColumn` y `gridRow` (`{ start, span }`).
- El adaptador lo pasa a CSS Grid de Taffy. Una fracción es `minmax(auto, Nfr)`, como en CSS.
- Taffy redondea a píxeles enteros. Lo dejamos así porque coincide con el ajuste a píxeles del lienzo.

**PDF con `@cantoo/pdf-lib` 2.11.1 y `@cantoo/fontkit` 2.0.12:**

- Es el fork mantenido de pdf-lib (septiembre de 2026), con la misma API, y usa fflate, como el formato. Todas sus dependencias son MIT o 0BSD.
- `exportPdf(scene, ids, options)` arma una página por capa, del tamaño de lo que dibuja.
- **Va como vectores**, con operadores PDF propios:
  - las formas y las regiones vectoriales, con su regla de relleno;
  - los rellenos y trazos sólidos, con su opacidad. El trazo de adentro o de afuera se hace recortando, como en el lienzo.
  - las rayas, los extremos y las uniones;
  - el recorte de los marcos;
  - los textos, con sus fuentes embebidas en subconjunto y los cortes de línea del motor de texto.
- **Se rasteriza solo ese nodo**, con el mismo motor que la pantalla, lo que PDF no dibuja igual que el lienzo:
  - gradientes e imágenes;
  - efectos y modos de fusión;
  - máscaras;
  - la opacidad de un grupo;
  - textos con caracteres que su fuente no tiene.

  Lo hace un callback `raster`, así `@oblicua-canvas/export` no depende del lienzo.
- Si no hay bytes de una fuente, se usa Helvetica. Un texto que Helvetica no puede escribir se rasteriza.

## Consecuencias

- El PDF se puede seleccionar y buscar, y escala sin perder calidad salvo en lo rasterizado, que sale a la escala de exportación.
- Quedan pendientes:
  - gradientes y patrones de imagen como objetos PDF nativos (shading), para no rasterizarlos;
  - PDF de varias páginas con hipervínculos y prototipos (H25).
- La interfaz (la opción PDF en Exportar) va en un commit aparte de este hito, junto con la de H15 y H16.
