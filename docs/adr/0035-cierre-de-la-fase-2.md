# ADR 0035: Cierre de la Fase 2 (Oblicua Canvas 0.2.0)

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §9 (H18); cierra los ADR 0028 a 0034

## Contexto

La Fase 2 (H11 a H17) llevó el editor a la par de un editor de diseño profesional:

| Hito | Contenido                                              | Formato | ADR  |
| ---- | ------------------------------------------------------ | ------- | ---- |
| H11  | Imágenes y efectos                                     | 1.1     | 0028 |
| H12  | Máscaras, booleanas vivas, redes vectoriales completas | 1.2     | 0029 |
| H13  | Componentes e instancias                               | 1.3     | 0030 |
| H14  | Variantes y propiedades de componente                  | 1.4     | 0031 |
| H15  | Variables (modos claro y oscuro) y estilos locales     | 1.5     | 0032 |
| H16  | Auto-layout (Taffy) y constraints                      | 1.6     | 0033 |
| H17  | Grilla y exportación PDF                               | 1.7     | 0034 |

H18 la cierra: rendimiento con componentes, el formato 1.x documentado y la versión `v0.2.0`.

## Decisión

**Una sola regla de diseño atraviesa la fase.** Instancias, variables, estilos y auto-layout guardan sus resultados en el documento. Cada copia tiene sus propiedades, cada vínculo su valor resuelto y cada hijo de un auto-layout su posición. El núcleo los mantiene al día después de cada comando, en la misma transacción y en este orden:

1. el comando;
2. componentes (overrides y propagación);
3. estilos y variables;
4. medición de textos;
5. auto-layout.

Así:

- render, hit-testing, exportación, Loro y cualquier lector del formato no necesitan saber de componentes, variables ni layout;
- deshacer revierte la causa junto con todos sus efectos.

**Rendimiento con componentes.** Cuando un comando solo cambia propiedades dentro de un componente, la propagación copia esas propiedades a las copias de esos nodos y no recorre cada instancia entera.

| Medición (componente de 21 nodos, 500 instancias, 10.500 nodos) | Antes  | Después             |
| --------------------------------------------------------------- | ------ | ------------------- |
| Cambiar una propiedad del componente (media)                    | ~35 ms | 1,4 ms (p99 1,9 ms) |
| Cambiar algo fuera del componente                               | —      | 0,002 ms            |
| Crear y deshacer una instancia                                  | —      | 0,34 ms             |

El benchmark está en `packages/core/src/bench/components.bench.ts`, con un presupuesto de 16 ms (un cuadro).

**Formato 1.x.**

- La especificación (`docs/formato/README.md`) documenta todos los agregados de 1.1 a 1.7 y suma un historial de versiones.
- Cada versión menor tiene su JSON Schema publicado (`ocanvas-1.0` a `ocanvas-1.7`) y su migración, que solo sube la versión.
- Todos los cambios fueron agregados compatibles: un lector 1.0 abre un archivo 1.7 con el aviso `newer-version` y conserva lo que no conoce.

**Demostración.** El archivo de demostración suma una página "Fase 2" con:

- un componente "Botón" vinculado a las variables de un tema, con dos instancias en marcos con auto-layout (uno en modo claro y otro en oscuro);
- una operación booleana con gradiente.

**Sincronización.** Quitar una propiedad opcional (por ejemplo, sacar el auto-layout) borra la clave en Loro y llega a las demás personas.

**Interfaces armadas con subagentes.** Las interfaces de H14 a H17 las hicieron subagentes con briefs cerrados. Antes de cada commit se revisó su trabajo y se volvieron a correr typecheck, lint, tests y E2E.

## Consecuencias

- Tag `v0.2.0` local, como `v0.1.0`: publicarlo depende de la licencia y del remoto.
- Pendientes para la Fase 3 y siguientes, anotados en cada ADR. Los principales:
  - índices de vínculos e instancias, si las mediciones con colaboración los piden;
  - gradientes nativos en el PDF;
  - el panel de recursos (Assets) con las bibliotecas compartidas (H29).
