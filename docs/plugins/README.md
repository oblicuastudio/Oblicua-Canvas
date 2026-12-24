# Plugins de Oblicua Canvas: API v1

Un plugin es una carpeta con un manifiesto, un archivo de código y, si querés, una interfaz en HTML. El código corre aislado (QuickJS en WebAssembly) y cambia el documento solo a través del objeto `oblicua`. Las decisiones de diseño están en el [ADR 0043](../adr/0043-plugins.md).

## Empezar

1. Armá una carpeta con estos archivos:

   ```text
   mi-plugin/
   ├─ manifest.json
   ├─ code.js
   └─ ui.html      (opcional)
   ```

2. En el editor, **Plugins → Importar plugin desde archivos…** y elegí los tres archivos juntos.
3. El plugin aparece en el menú Plugins. Para probar cambios, volvé a importarlo: si el `id` es el mismo, se reemplaza.

## Manifiesto

```json
{
  "id": "acme.contador",
  "name": "Contador de capas",
  "version": "1.0.0",
  "api": "1",
  "main": "code.js",
  "ui": "ui.html",
  "description": "Cuenta las capas de la página.",
  "author": "Acme",
  "access": "page",
  "network": ["https://api.acme.com"]
}
```

| Campo         | Obligatorio | Qué es                                                                                             |
| ------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| `id`          | Sí          | Identificador estable, en minúsculas: letras, números, `.` y `-`. Separa los datos de cada plugin. |
| `name`        | Sí          | Nombre en el menú.                                                                                 |
| `main`        | Sí          | Archivo de código, relativo al manifiesto.                                                         |
| `version`     | No          | Texto libre; se recomienda semver.                                                                 |
| `api`         | No          | Versión de la API. Hoy solo `"1"`.                                                                 |
| `ui`          | No          | Archivo HTML de la interfaz.                                                                       |
| `access`      | No          | `"page"` (por defecto): solo la página actual. `"document"`: todas las páginas.                    |
| `network`     | No          | Dominios `https://` a los que puede conectarse la interfaz. Sin esto, la interfaz no tiene red.    |
| `description` | No          | Se muestra en el diálogo de plugins.                                                               |
| `author`      | No          | Idem.                                                                                              |

## Cómo corre

- **El código principal corre al abrir el plugin.** Si no tiene interfaz, lo normal es que termine con `oblicua.closePlugin()`.
- **Cada turno es un paso del historial.** Un turno es el código principal, o el manejo de un mensaje de la interfaz o de un evento. Deshacer revierte todo el turno.
- **Si un turno termina con una excepción sin atrapar, no queda nada de lo que hizo**, y el editor muestra el error.
- Cada turno puede tardar hasta **2 segundos**, y el plugin puede usar hasta **64 MB**. Si se pasa, se corta.
- Las promesas se resuelven dentro del mismo turno. **No hay `setTimeout`, `fetch` ni DOM** en el código del plugin: para la red, usá la interfaz.
- Corre un plugin a la vez. Abrir otro cierra el anterior.

## Nodos

`oblicua` nunca devuelve objetos vivos: devuelve **copias** de los nodos. Para cambiar algo, pedilo con `oblicua.update`, y volvé a leer el nodo si necesitás el resultado.

Una copia trae las propiedades del [formato `.ocanvas`](../formato/README.md), más:

- `parent`: id del contenedor.
- `children`: ids de los hijos, de abajo hacia arriba.
- `x`, `y`: posición relativa al contenedor (de `transform`).
- `width`, `height`: tamaño (de `size`).

Al crear o cambiar, podés usar los mismos atajos `x`, `y`, `width` y `height`, o las propiedades del formato (`transform`, `size`, `fills`, `strokes`, `opacity`, `cornerRadius`, `characters`, `style`…). Los valores se validan como cualquier cambio del editor: uno inválido lanza un error.

Los colores van de 0 a 1:

```js
oblicua.create('rectangle', {
  name: 'Tarjeta',
  x: 40,
  y: 40,
  width: 200,
  height: 120,
  cornerRadius: 12,
  fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
});
```

## Referencia de `oblicua`

Los tipos completos están en [`packages/plugin-api/src/types.ts`](../../packages/plugin-api/src/types.ts).

### Leer

| Función                          | Devuelve                                                             |
| -------------------------------- | -------------------------------------------------------------------- |
| `oblicua.getNode(id)`            | El nodo, o `null` si no existe o no está a tu alcance.               |
| `oblicua.getChildren(id)`        | Los hijos.                                                           |
| `oblicua.findAll(query?, root?)` | Los nodos del subárbol (por defecto, la página) que cumplen `query`. |
| `oblicua.currentPage`            | La página actual.                                                    |
| `oblicua.getPages()`             | Todas las páginas. Requiere `"access": "document"`.                  |
| `oblicua.selection`              | La selección, en orden.                                              |
| `oblicua.getBounds(id)`          | Lo que ocupa la capa en la página, o `null`.                         |
| `oblicua.getViewport()`          | La parte de la página que se ve, sin lo que tapan los paneles.       |

`query` acepta `type` (por ejemplo, `'text'`), `name` (exacto) y `nameContains` (sin distinguir mayúsculas).

### Cambiar

| Función                                           | Qué hace                                                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oblicua.create(type, props?, { parent, index })` | Crea `frame`, `group`, `rectangle`, `ellipse`, `polygon`, `star`, `line`, `vector` o `text`. Devuelve la copia. Las formas empiezan en 100 × 100. |
| `oblicua.update(id, props)`                       | Cambia propiedades. Devuelve la copia nueva.                                                                                                      |
| `oblicua.duplicate(ids)`                          | Copia capas en el lugar, arriba de cada original. Devuelve las copias. Un componente principal se copia como instancia.                           |
| `oblicua.zoomToSelection()`                       | Encuadra la selección cuando termina el turno, sin pasar del 100 % (o del zoom que ya había).                                                     |
| `oblicua.remove(ids)`                             | Borra uno o varios nodos. Borrar páginas requiere `"access": "document"`.                                                                         |
| `oblicua.move(ids, parent, index?)`               | Cambia de contenedor, sin moverlos visualmente.                                                                                                   |
| `oblicua.group(ids, name?)`                       | Agrupa. Devuelve el grupo.                                                                                                                        |
| `oblicua.ungroup(id)`                             | Desagrupa. Devuelve los ids que quedaron sueltos.                                                                                                 |
| `oblicua.setSelection(ids)`                       | Cambia la selección (solo capas de la página actual).                                                                                             |
| `oblicua.createPage(name?)`                       | Crea una página y va a ella. Requiere `"access": "document"`.                                                                                     |
| `oblicua.setCurrentPage(id)`                      | Cambia de página. Requiere `"access": "document"`.                                                                                                |

Las operaciones no cambian la selección de la persona salvo `setSelection`, `remove` (saca lo borrado) y los cambios de página.

### Datos propios

`oblicua.setPluginData(id, clave, valor)` guarda texto en el nodo, separado por el `id` del plugin. Viaja con el archivo y con la colaboración. Cada valor puede tener hasta 100 KB; guardar `''` borra la clave.

`oblicua.getPluginData(id, clave)` devuelve `''` si no hay nada. `oblicua.getPluginDataKeys(id)` lista las claves.

### Interfaz, avisos y eventos

| Función                                             | Qué hace                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------ |
| `oblicua.notify(texto, { error, timeout })`         | Muestra un aviso abajo del lienzo.                                 |
| `oblicua.ui.postMessage(dato)`                      | Manda un dato (JSON) a la interfaz.                                |
| `oblicua.ui.onmessage = (dato) => {}`               | Recibe lo que manda la interfaz. Cada mensaje es un turno.         |
| `oblicua.ui.resize(ancho, alto)`                    | Cambia el tamaño del panel (de 120 × 80 a 1600 × 1200).            |
| `oblicua.ui.show()`, `oblicua.ui.hide()`            | Muestra u oculta el panel sin cerrar el plugin.                    |
| `oblicua.on(evento, fn)`, `oblicua.off(evento, fn)` | `selectionchange`, `pagechange` y `close`.                         |
| `oblicua.closePlugin(texto?)`                       | Termina el plugin. Si pasás un texto, se muestra como aviso.       |
| `console.log/info/warn/error`                       | Escriben en la consola del navegador con el prefijo `[plugin id]`. |

## Interfaz

El HTML del plugin se muestra en un panel flotante, dentro de un iframe aislado: origen nulo, sin acceso al editor, con una CSP que solo deja conectarse a los dominios de `network`. Para hablar con el código, usá `postMessage`:

```html
<button id="contar">Contar</button>
<p id="resultado"></p>
<script>
  document.getElementById('contar').onclick = () => {
    parent.postMessage({ pluginMessage: { tipo: 'contar' } }, '*');
  };
  window.onmessage = (event) => {
    const mensaje = event.data.pluginMessage;
    if (mensaje?.tipo === 'total') {
      document.getElementById('resultado').textContent = mensaje.total + ' capas';
    }
  };
</script>
```

```js
// code.js
oblicua.ui.resize(240, 120);
oblicua.ui.onmessage = (mensaje) => {
  if (mensaje.tipo === 'contar') {
    oblicua.ui.postMessage({ tipo: 'total', total: oblicua.findAll().length });
  }
};
```

El panel se puede cerrar con la ×; eso cierra el plugin y dispara el evento `close`.

## Plugins incluidos

Vienen 30, gratis y sin instalar nada ([ADR 0087](../adr/0087-plugins-incluidos.md)). Están en Recursos → Plugins, en el menú Plugins y en las acciones rápidas. Usan la misma API que cualquier otro, así que sirven de muestra: el código está en [`packages/plugin-api/src/builtin`](../../packages/plugin-api/src/builtin).

- **Contenido:** Texto de relleno, Datos de ejemplo, Gráfico, Tabla, Código QR, Calendario, Avatares, Wireframes y Botones.
- **Color y estilo:** Paleta de colores, Degradados, Sombras suaves, Escala tipográfica, Modo oscuro y Cambiar letras.
- **Dibujar:** Manchas y ondas, Patrones, Confeti, Isométrico, Maqueta de dispositivo, Repetir, Grilla de rectángulos y Flechas de flujo.
- **Revisar y ordenar:** Medidas, Contraste, Revisar el diseño, Elegir parecidas, Renombrar capas, Renombrar en secuencia y Limpiar la página.

Los dos más simples para empezar a leer son la Grilla (con interfaz) y Renombrar en secuencia (sin interfaz), en [`examples.ts`](../../packages/plugin-api/src/examples.ts).

## Compatibilidad

La API v1 no va a cambiar de forma incompatible: lo nuevo se agrega como funciones o propiedades opcionales. Un cambio incompatible sería la API 2, y el manifiesto la pediría con `"api": "2"`.
