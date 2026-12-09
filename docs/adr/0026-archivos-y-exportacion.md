# ADR 0026: Archivos `.ocanvas` y exportación PNG y SVG

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.4, §4.9 y §9 (H9); amplía ADR 0006, 0011, 0018 y 0019

## Contexto

Hasta H8 los documentos vivían solo en el dispositivo (IndexedDB, ADR 0019). En H9 se convierten en archivos que se abren, se guardan, se mandan y se versionan, y las capas se exportan como imágenes.

## Decisión

**Contenedor `.ocanvas`** (en el SDK, `@oblicua-canvas/format`, con `fflate` 0.8.3, MIT). Es el ZIP que describe §4.4:

- `mimetype` va primero y sin comprimir, para reconocer el archivo;
- después `manifest.json`, con la versión, el generador, la fecha, las páginas y los assets con su SHA-256;
- después `document.json`, el mismo JSON que la variante plana `.ocanvas.json`;
- después `assets/<sha256>.<ext>`, sin repetir (se usan desde la Fase 2);
- y `thumbnail.png`, una miniatura de la página actual de hasta 480 px de lado.

Detalles de la lectura y la escritura:

- `writeOblicua`, `readOblicua` y `readOblicuaAny` leen y escriben las dos variantes. Abrir reconoce el ZIP por sus primeros bytes (`PK`); si no es un ZIP, lo lee como JSON.
- `document.json` manda: un manifiesto roto no impide abrir el archivo.
- El estado CRDT (`state/document.loro`) no se escribe todavía. El historial vive en el dispositivo, y el archivo es una copia limpia del documento.
- Se usa `fflate` 0.8.3 y no la 0.8.4, porque esa salió el mismo día y el repositorio exige una antigüedad mínima de versiones.
- Las migraciones ya estaban (H1). Abrir un archivo de una versión anterior lo migra y avisa; uno de una versión menor más nueva conserva lo que no se entiende.

**El documento vive en el dispositivo; el archivo es una copia.**

- **Abrir:** importa el archivo como un documento nuevo del dispositivo y lo abre en la misma pestaña, sin recargar. Abrir dos veces el mismo archivo hace dos copias, como importar en Figma.
- **Documento nuevo y Recientes** (los documentos de este dispositivo, del más reciente al más viejo) cambian de documento igual. Antes de cambiar, se guarda lo pendiente del documento anterior.
- **Guardar (Ctrl/⌘+S):** en Chrome y Edge usa File System Access. La primera vez pregunta dónde guardar, y las siguientes escribe sobre el mismo archivo. Se recuerda el archivo de cada documento (en IndexedDB, y en memoria durante la sesión). Si el navegador retiró el permiso, lo vuelve a pedir.
- **Guardar como (Ctrl/⌘+Mayús+S)** siempre pregunta. Un nombre que termina en `.json` guarda la variante plana.
- **Firefox y Safari:** abrir usa un `<input type="file">` y guardar descarga el archivo.
- **Soltar un archivo** sobre el editor lo abre.
- La barra de estado avisa qué se guardó, qué se abrió y qué falló. Un archivo inválido no cambia nada.

**Exportar** (`@oblicua-canvas/export`):

- **PNG:** con el mismo motor que la pantalla (`rasterizeNodes`). Se dibuja solo la capa y sus hijos, sin lo que tienen alrededor ni el recorte de sus contenedores, sobre fondo transparente. El recuadro es el de lo que dibujan, con trazos, redondeado a píxeles enteros.
- **SVG semántico, desde el modelo:**
  - grupos con el nombre de cada capa como `id`;
  - `<rect>` (con `rx`) y `<ellipse>` cuando se puede, y `<path>` para el resto;
  - `<text>` con un `<tspan>` por línea (los cortes de línea reales, con el motor de texto) y por tramo de estilo;
  - gradientes en `<defs>`;
  - `clip-path` para el recorte de los marcos y para los trazos de adentro, y `mask` para los de afuera;
  - opacidad y modos de fusión (`mix-blend-mode`).
- **Configuración por capa:** cada capa guarda sus exportaciones en `exportSettings` (formato, escala y sufijo), como la sección Export de Figma. "Exportar" descarga un archivo por configuración, o un PNG a 1× si la capa no tiene ninguna. Ctrl/⌘+Mayús+E exporta la selección.
- **Nombres de archivo** como Figma: el nombre de la capa, el sufijo o "@2x", y la extensión.

**Límite de paquetes:** `@oblicua-canvas/export` deja la lista de paquetes sin DOM. Usa el renderer, que declara los tipos del `<canvas>`. Los dos siguen corriendo en Node, y las pruebas de exportación corren ahí.

## Consecuencias

- **PDF:** sigue en la Fase 2. Una configuración `pdf` que venga en un archivo se conserva, pero no exporta.
- **SVG:**
  - los gradientes angulares y de diamante no existen en SVG: salen como lineal y radial, respectivamente;
  - el texto usa las fuentes por nombre y no las embebe. Para que se vea igual en cualquier lado hay que tener la fuente, o convertir a contornos (más adelante).
- **Pruebas:** File System Access solo se puede probar en Chromium, y en las pruebas se simula el selector. La descarga y el `<input type="file">` se prueban en los tres navegadores.
- **Recientes** muestra los documentos del dispositivo, no los archivos del disco. Los archivos sueltos se abren con Abrir o soltándolos.
