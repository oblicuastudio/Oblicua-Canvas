# Plugins de Oblik: API v1

Un plugin es una carpeta con un manifiesto, un archivo de código y, si querés, una interfaz en HTML. El código corre aislado (QuickJS en WebAssembly) y cambia el documento solo a través del objeto `oblik`. Las decisiones de diseño están en el [ADR 0043](../adr/0043-plugins.md).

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

- **El código principal corre al abrir el plugin.** Si no tiene interfaz, lo normal es que termine con `oblik.closePlugin()`.
- **Cada turno es un paso del historial.** Un turno es el código principal, o el manejo de un mensaje de la interfaz o de un evento. Deshacer revierte todo el turno.
- **Si un turno termina con una excepción sin atrapar, no queda nada de lo que hizo**, y el editor muestra el error.
- Cada turno puede tardar hasta **2 segundos**, y el plugin puede usar hasta **64 MB**. Si se pasa, se corta.
- Las promesas se resuelven dentro del mismo turno. **No hay `setTimeout`, `fetch` ni DOM** en el código del plugin: para la red, usá la interfaz.
- Corre un plugin a la vez. Abrir otro cierra el anterior.

## Nodos

`oblik` nunca devuelve objetos vivos: devuelve **copias** de los nodos. Para cambiar algo, pedilo con `oblik.update`, y volvé a leer el nodo si necesitás el resultado.

Una copia trae las propiedades del [formato `.oblik`](../formato/README.md), más:

- `parent`: id del contenedor.
- `children`: ids de los hijos, de abajo hacia arriba.
- `x`, `y`: posición relativa al contenedor (de `transform`).
- `width`, `height`: tamaño (de `size`).

Al crear o cambiar, podés usar los mismos atajos `x`, `y`, `width` y `height`, o las propiedades del formato (`transform`, `size`, `fills`, `strokes`, `opacity`, `cornerRadius`, `characters`, `style`…). Los valores se validan como cualquier cambio del editor: uno inválido lanza un error.

Los colores van de 0 a 1:

```js
oblik.create('rectangle', {
  name: 'Tarjeta',
  x: 40,
  y: 40,
  width: 200,
  height: 120,
  cornerRadius: 12,
  fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
});
```

## Referencia de `oblik`

Los tipos completos están en [`packages/plugin-api/src/types.ts`](../../packages/plugin-api/src/types.ts).

### Leer

| Función                        | Devuelve                                                             |
| ------------------------------ | -------------------------------------------------------------------- |
| `oblik.getNode(id)`            | El nodo, o `null` si no existe o no está a tu alcance.               |
| `oblik.getChildren(id)`        | Los hijos.                                                           |
| `oblik.findAll(query?, root?)` | Los nodos del subárbol (por defecto, la página) que cumplen `query`. |
| `oblik.currentPage`            | La página actual.                                                    |
| `oblik.getPages()`             | Todas las páginas. Requiere `"access": "document"`.                  |
| `oblik.selection`              | La selección, en orden.                                              |

`query` acepta `type` (por ejemplo, `'text'`), `name` (exacto) y `nameContains` (sin distinguir mayúsculas).

### Cambiar

| Función                                         | Qué hace                                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oblik.create(type, props?, { parent, index })` | Crea `frame`, `group`, `rectangle`, `ellipse`, `polygon`, `star`, `line`, `vector` o `text`. Devuelve la copia. Las formas empiezan en 100 × 100. |
| `oblik.update(id, props)`                       | Cambia propiedades. Devuelve la copia nueva.                                                                                                      |
| `oblik.remove(ids)`                             | Borra uno o varios nodos. Borrar páginas requiere `"access": "document"`.                                                                         |
| `oblik.move(ids, parent, index?)`               | Cambia de contenedor, sin moverlos visualmente.                                                                                                   |
| `oblik.group(ids, name?)`                       | Agrupa. Devuelve el grupo.                                                                                                                        |
| `oblik.ungroup(id)`                             | Desagrupa. Devuelve los ids que quedaron sueltos.                                                                                                 |
| `oblik.setSelection(ids)`                       | Cambia la selección (solo capas de la página actual).                                                                                             |
| `oblik.createPage(name?)`                       | Crea una página y va a ella. Requiere `"access": "document"`.                                                                                     |
| `oblik.setCurrentPage(id)`                      | Cambia de página. Requiere `"access": "document"`.                                                                                                |

Las operaciones no cambian la selección de la persona salvo `setSelection`, `remove` (saca lo borrado) y los cambios de página.

### Datos propios

`oblik.setPluginData(id, clave, valor)` guarda texto en el nodo, separado por el `id` del plugin. Viaja con el archivo y con la colaboración. Cada valor puede tener hasta 100 KB; guardar `''` borra la clave.

`oblik.getPluginData(id, clave)` devuelve `''` si no hay nada. `oblik.getPluginDataKeys(id)` lista las claves.

### Interfaz, avisos y eventos

| Función                                         | Qué hace                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `oblik.notify(texto, { error, timeout })`       | Muestra un aviso abajo del lienzo.                                 |
| `oblik.ui.postMessage(dato)`                    | Manda un dato (JSON) a la interfaz.                                |
| `oblik.ui.onmessage = (dato) => {}`             | Recibe lo que manda la interfaz. Cada mensaje es un turno.         |
| `oblik.ui.resize(ancho, alto)`                  | Cambia el tamaño del panel (de 120 × 80 a 1600 × 1200).            |
| `oblik.ui.show()`, `oblik.ui.hide()`            | Muestra u oculta el panel sin cerrar el plugin.                    |
| `oblik.on(evento, fn)`, `oblik.off(evento, fn)` | `selectionchange`, `pagechange` y `close`.                         |
| `oblik.closePlugin(texto?)`                     | Termina el plugin. Si pasás un texto, se muestra como aviso.       |
| `console.log/info/warn/error`                   | Escriben en la consola del navegador con el prefijo `[plugin id]`. |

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
oblik.ui.resize(240, 120);
oblik.ui.onmessage = (mensaje) => {
  if (mensaje.tipo === 'contar') {
    oblik.ui.postMessage({ tipo: 'total', total: oblik.findAll().length });
  }
};
```

El panel se puede cerrar con la ×; eso cierra el plugin y dispara el evento `close`.

## Ejemplos incluidos

El menú Plugins trae dos ejemplos, con el código en [`packages/plugin-api/src/examples.ts`](../../packages/plugin-api/src/examples.ts):

- **Grilla de rectángulos:** con interfaz. Crea una grilla dentro de un marco.
- **Renombrar en secuencia:** sin interfaz. Numera las capas seleccionadas de arriba hacia abajo.

## Compatibilidad

La API v1 no va a cambiar de forma incompatible: lo nuevo se agrega como funciones o propiedades opcionales. Un cambio incompatible sería la API 2, y el manifiesto la pediría con `"api": "2"`.
