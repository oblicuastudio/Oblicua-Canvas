# ADR 0043: Runtime de plugins y API v1

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.10 y §9 (H26)

## Contexto

H26 abre la Fase 4 con plugins: código de terceros que lee y cambia el documento. La arquitectura dejó elegido QuickJS-WASM, a confirmar con un spike, y una regla: **la API es una capa sobre los comandos**. Hacía falta decidir:

- cómo se aísla el código y cuánto puede tardar o gastar;
- qué ve el plugin del documento y cómo pide cambios;
- cómo se agrupan sus cambios en el historial;
- qué permisos declara y cómo se aplican;
- cómo corre su interfaz.

## Decisión

**Sandbox: QuickJS compilado a WebAssembly** (`quickjs-emscripten-core` 0.32 con la variante `release-sync`, MIT).

- El spike lo confirmó: carga en Node y en el navegador, el manejador de interrupciones corta un bucle infinito y el límite de memoria detiene una fuga.
- Corre en el hilo principal, así la API es síncrona, como la de Figma.
- Cada **turno** tiene un presupuesto de 2 s y la máquina, 64 MB. Al vencer, el turno se corta con un error.
- El plugin no ve el DOM, la red, `fetch`, `setTimeout` ni objetos del editor. Solo ve `oblicua` y `console`.
- Se comunica por una única función nativa con argumentos y respuestas en JSON, que el preludio esconde después de armar `oblicua`. `oblicua` y `console` están congelados.
- El `.wasm` (491 KiB, 194 KiB con Brotli) se baja solo al correr el primer plugin; no entra en la carga inicial.

**API v1** (`oblicua.*`, documentada en [docs/plugins](../plugins/README.md)):

- **Lectura:** `getNode`, `getChildren`, `findAll`, `currentPage`, `getPages` y `selection`.
  - Los nodos llegan como **copias JSON**, no como objetos vivos: con las propiedades del formato `.ocanvas`, más `parent`, `children` y los atajos `x`, `y`, `width` y `height`.
- **Cambios:** `create`, `update`, `remove`, `move`, `group`, `ungroup`, `setSelection`, `createPage` y `setCurrentPage`.
  - Cada uno ejecuta el comando del núcleo que corresponde (`createNode`, `updateNodes`, `groupNodes`…), con un contexto que no toca la selección ni la página de la persona salvo que el plugin lo pida.
  - Así valen las mismas validaciones, las reglas de componentes, variables y auto-layout, y la sincronización.
- **Datos propios:** `getPluginData` y `setPluginData`, en el `pluginData` de cada nodo, que ya estaba en el formato desde 1.0. Van separados por id de plugin, hasta 100 KB por valor.
- **Interfaz y ciclo de vida:** `notify`, `ui.postMessage`, `ui.onmessage`, `ui.resize`, `ui.show`, `ui.hide`, `on` y `off` (`selectionchange`, `pagechange` y `close`) y `closePlugin`.

**Historial: un turno es un paso.**

- Un turno es una ejecución del plugin: el código principal, un mensaje de la interfaz o un evento, con las promesas que deja pendientes.
- Corre dentro del comando `plugins.run`, así que todo lo que hace se deshace de una vez.
- **Si termina con un error sin atrapar, no queda nada de lo que hizo.**
- En un documento de solo lectura, los cambios fallan con un error claro.

**Manifiesto** (`manifest.json`): `id`, `name`, `version`, `api` (`"1"`), `main`, `ui`, `description`, `author`, `access` y `network`.

- `access: "page"` (por defecto) limita al plugin a la página actual. `"document"` le da todas las páginas.
- `network` lista dominios `https://` y se aplica con la CSP de la interfaz.

**Interfaz:** un iframe `sandbox="allow-scripts"`, sin `allow-same-origin`, así que tiene origen nulo.

- Se arma con `srcdoc` y una CSP (`default-src 'none'`, `connect-src` solo a los dominios del manifiesto) que va antes que cualquier etiqueta del plugin.
- Los mensajes son los de Figma: `parent.postMessage({ pluginMessage }, '*')` y `event.data.pluginMessage`.
- El editor solo acepta los que vienen de ese iframe.

**Editor:**

- Menú Plugins con los ejemplos y los importados, y "Ejecutar el último" (Ctrl/⌘+Alt+P).
- Importar desde archivos: el manifiesto, el código y la interfaz. Lo importado se guarda en el dispositivo.
- Diálogo para administrar los plugins, panel flotante para la interfaz y avisos abajo del lienzo.
- Corre un plugin a la vez, como en Figma.

## Consecuencias

- Un plugin no puede romper el documento ni el editor: pasa por los comandos, se deshace de una vez y se corta si se cuelga o gasta de más.
- La API se puede versionar: el preludio y la fachada son la v1. Una v2 puede convivir con otra fachada sin tocar el núcleo.
- **Lo que falta para abrir la API a terceros** (riesgo 12 de la arquitectura):
  - una revisión de seguridad del puente y del iframe;
  - un registro o directorio de plugins;
  - permisos que se muestren al instalar.
- **Limitaciones de la v1, que se pueden agregar sin romperla:**
  - el plugin no tiene temporizadores ni red propios (la red va por su interfaz);
  - no hay acceso a componentes, variables ni estilos más allá de leer y escribir propiedades;
  - no hay `clientStorage`;
  - no hay exportación de imágenes desde el plugin.
- Los plugins viven en cada dispositivo; no viajan con el documento ni se comparten entre el equipo. Eso va con las bibliotecas compartidas (H29) o un directorio.

## Alternativas descartadas

- **SES / Hardened JS (Penpot):** más rápido, pero comparte el motor con el editor. Un error en el endurecimiento expone todo. Figma pasó por eso y terminó en QuickJS.
- **Worker con RPC:** buen aislamiento, pero obliga a una API asíncrona, con muchos viajes por cada lectura del documento.
- **Nodos vivos (proxies) en lugar de copias:** más parecido a Figma, pero cada lectura de propiedad cruzaría la frontera, y el puente tendría que seguir identidades entre turnos. Con copias JSON el puente es una sola función y fácil de auditar.
- **Un paso del historial por operación:** un plugin que crea una grilla de 100 celdas dejaría 100 pasos. Figma agrupa igual que acá.
