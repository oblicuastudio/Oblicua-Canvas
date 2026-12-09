# ADR 0019: Sincronización con Loro: reconciliación, ids repetidos, guardado y pestañas

- **Estado:** Aceptada
- **Fecha:** 2026-12-06
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.3 y §4.11; amplía ADR 0005 y 0011

## Contexto

En el hito H2 se conectó el modelo de `core` con Loro. Las pruebas con tres personas simuladas, con mensajes demorados, desordenados y cruzados, mostraron que una traducción directa de eventos no alcanza:

- Con concurrencia, Loro emite secuencias intermedias (por ejemplo, crear y borrar el mismo nodo, o "resucitar" un nodo borrado cuando un movimiento concurrente le gana al borrado) y no siempre menciona los cambios implícitos.
- Loro **atrapa las excepciones** de sus callbacks: un error al aplicar un cambio no llega a quien llamó a `import()`.
- Deshacer un borrado recrea los nodos con el mismo id de Oblicua Canvas, pero como nodos nuevos de Loro (Loro no permite mover un nodo que ya está borrado). Si dos personas deshacen el mismo borrado a la vez, quedan dos nodos con el mismo id.
- Loro desempata los cambios concurrentes por id de par, que es aleatorio: el resultado de un mismo escenario cambia entre corridas.

## Decisión

**Representación.** Un `LoroTree` (`nodes`) con un nodo de Loro por cada nodo de Oblicua Canvas. El mapa de datos de cada nodo guarda una clave por propiedad (incluidos `id` y `type`), con último escritor gana por propiedad. Los datos del archivo van en el mapa `file`.

**Cambios locales.** Cada parche se traduce a una operación de Loro, y cada evento de cambio se confirma como un commit. El índice de `move` tiene la misma semántica en los dos lados (posición después de quitar el nodo).

**Cambios importados: reconciliación, no traducción.** El puerto `DocBackend` entrega una función que recibe la transacción viva (`RemoteChange`). El backend compara el estado final de Loro con el modelo y aplica solo la diferencia neta:

1. Elimina lo que el modelo tiene y en Loro ya no está vivo.
2. Reconcilia los hijos de cada contenedor afectado de arriba hacia abajo (así no se forman ciclos). Resuelve también los hijos que el modelo tiene de más: si en Loro no están vivos se eliminan, y si están en otro lado se encola su contenedor real.
3. Aplica las propiedades cambiadas, solo desde el nodo vigente de cada id.

**Ids repetidos.** Si dos nodos vivos tienen el mismo id, queda el primero en el orden del documento y los demás se borran con su subárbol. Toda persona que ve las dos copias ve el mismo orden, así que todas eligen igual. Se aplica al importar (solo si hay choque) y al abrir el documento.

**Errores.** Si una reconciliación falla, el backend lo informa (`onError`) y reconcilia el árbol completo, en lugar de quedar desincronizado. Los tests exigen cero errores.

**Reparaciones.** Al abrir, y después de cada cambio remoto, se eliminan los grupos vacíos y se crea una página si no queda ninguna (dos personas borraron todas a la vez).

**Guardado local.** Snapshot de Loro más cambios incrementales en IndexedDB. Se guarda todo lo cambiado desde el último guardado, propio o de otra pestaña, agrupado cada 250 ms. Cada 50 cambios se compacta en una sola transacción: se importan los cambios guardados, se escribe el snapshot y se borran exactamente esos cambios, así no se pierde lo que otra pestaña escribió mientras tanto.

**Pestañas.** `BroadcastChannel`: cada cambio local se difunde. Una pestaña que se abre saluda con su versión y las demás le responden con lo que le falta (y ella les devuelve lo que les falta).

**Carga.** La app usa `loro-crdt/web`, que inicializa el WASM de forma asíncrona. `@oblicua-canvas/sync` se carga con `import()` después de pintar la interfaz (cumple ADR 0015). El entry `browser` de Loro se descartó porque descarga el WASM con XHR sincrónico.

## Consecuencias

- El fuzzing de convergencia (tres pares, mensajes demorados y desordenados, deshacer y rehacer) se corre en CI con 150 escenarios y con `OBLICUA_FUZZ_RUNS=5000` como prueba de estrés. Fija los ids de par para que cada contraejemplo se reproduzca con su semilla, y los casos que encontró quedaron como tests de regresión con las seis asignaciones posibles.
- Cuando dos personas deshacen el mismo borrado a la vez, los cambios que una haga sobre su copia antes de enterarse de la otra pueden perderse si su copia no es la que queda. Es un caso raro y aceptado.
- La reconciliación lee el estado de Loro de los contenedores afectados. Con lotes muy grandes (por ejemplo, una pestaña que se pone al día con miles de cambios) es más lenta que una traducción directa; se medirá cuando llegue el servidor (H19).
