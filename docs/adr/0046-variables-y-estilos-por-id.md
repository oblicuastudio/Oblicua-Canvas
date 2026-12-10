# ADR 0046: Variables, estilos y propiedades de componente como mapas por id en Loro

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** ADR 0005 (Loro), ADR 0019 (reconciliación), ADR 0032 (variables y estilos), ADR 0031 (propiedades de componente), ADR 0038 (comentarios)

## Contexto

En el formato y en el modelo, las variables, las colecciones y los estilos son listas en la raíz del documento (`variableCollections`, `variables`, `styles`). Las propiedades de un componente o de un conjunto de variantes son un registro por nombre (`propertyDefinitions`). Los comandos del núcleo escriben siempre la lista o el registro entero.

Hasta ahora, en Loro cada una de esas propiedades era **un solo valor** del mapa de datos del nodo. Con dos personas editando a la vez ganaba la última lista entera:

- si Ana crea la variable "Rojo" y Beto crea "Gap" al mismo tiempo, queda una sola;
- si Ana renombra una variable mientras Beto le cambia el valor en un modo, se pierde uno de los dos cambios;
- lo mismo con dos modos agregados a la vez, dos estilos nuevos o dos propiedades de componente.

## Decisión

**El formato y el modelo no cambian.** Cambia solo cómo se guardan esas propiedades en Loro (`packages/sync/src/loro/keyed.ts`):

- **Lista por id** (`variableCollections`, `variables`, `styles`, y `modes` dentro de cada colección): un `LoroMap` con
  - `items`: un mapa por id, y cada elemento es otro mapa con un campo por clave (último escritor gana **por campo**);
  - `order`: una `LoroMovableList` con los ids, para conservar el orden de la lista.
- **Registro** (`propertyDefinitions`, y `valuesByMode` dentro de cada variable): la misma estructura, con una entrada por clave. El orden se guarda porque es el orden en que el panel muestra las propiedades.

**Escritura:** el modelo sigue mandando la lista entera en cada `set`. El backend la compara con lo que hay en Loro y aplica solo la diferencia: borra los elementos que ya no están, escribe los campos que cambiaron y lleva el orden al nuevo con la menor cantidad de inserciones y movimientos. Deshacer funciona igual, porque deshacer también es un `set` con la lista anterior.

**Lectura:** `readFile`, la reconciliación y la recuperación completa leen esos contenedores y los devuelven como listas y registros. El orden se arma con `order`, sin repetidos, salteando lo borrado y con cualquier elemento que no tenga lugar en el orden al final (por id, para que todos vean lo mismo). Ante cambios importados, el backend ya no usa los valores del evento: marca qué propiedades cambiaron (incluidos los eventos de contenedores anidados, `[nodes, nodo, clave, …]`) y lee su valor final.

**Documentos guardados antes:** tienen esas propiedades como valores comunes. Se leen igual y se pasan a contenedor la primera vez que se escriben. No hace falta una migración del formato ni de lo guardado en el dispositivo o en el servidor.

## Resultado de la concurrencia

| Las dos personas a la vez                    | Antes               | Ahora                                   |
| -------------------------------------------- | ------------------- | --------------------------------------- |
| Crean una variable o un estilo cada una      | Queda uno           | Quedan los dos                          |
| Renombran una variable y le cambian un valor | Se pierde un cambio | Quedan los dos                          |
| Agregan un modo cada una                     | Queda uno           | Quedan los dos, con sus valores         |
| Agregan una propiedad de componente cada una | Queda una           | Quedan las dos                          |
| Una borra una variable y la otra la cambia   | Depende del orden   | Gana el borrado; deshacerlo la recupera |
| Cambian el mismo campo                       | Último gana         | Último gana (igual que las capas)       |

## Límites conocidos

- Dentro de un campo, el valor sigue siendo entero: las pinturas de un estilo o la lista de `variantOptions` de una propiedad se reemplazan completas.
- La concurrencia puede dejar combinaciones que ningún comando produce solo: una variable creada en una colección que otra persona borró a la vez, o un valor para un modo que se borró. Ya podía pasar antes. El modelo las tolera (la variable no aparece en ninguna colección, el valor sobrante no se usa); una reparación explícita queda para cuando haga falta.
- Renombrar una propiedad de componente es borrarla y crearla con otro nombre, así que pasa al final de la lista (como en el modelo).

## Pruebas

- `backend.test.ts`: siete escenarios de dos personas (variables, renombrar y cambiar valor, modos, borrar contra cambiar y deshacer, estilos, propiedades de componente, documento viejo). Los siete fallan con el guardado anterior.
- El fuzzing de convergencia de tres pares ahora incluye colecciones, modos, variables y estilos (`token` en `@oblicua-canvas/core/testing`).
- Con esas intenciones, la prueba de propiedades del núcleo encontró que deshacer el primer estilo aplicado a una capa dejaba `styleIds: undefined` en el nodo. `applySet` ahora borra la clave cuando el valor es `undefined`.
