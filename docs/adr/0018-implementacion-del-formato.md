# ADR 0018: Implementación del formato con Zod

- **Estado:** Aceptada
- **Fecha:** 2026-12-04
- **Referencia:** [docs/formato/README.md](../formato/README.md); amplía ADR 0006

## Contexto

ADR 0006 fijó un formato JSON documentado, con JSON Schema publicado y conservación de campos desconocidos. Al implementarlo en H1 aparecieron tres problemas concretos:

- TypeScript no infiere la recursión mutua entre nodos (un marco contiene nodos que pueden ser marcos) a través de una unión discriminada.
- Los objetos de Zod descartan las claves desconocidas.
- Los mensajes de error de Zod salen en inglés por defecto.

## Decisión

- **Esquema:** Zod 4 es la fuente única. Los contenedores recursivos (`frame`, `group`) declaran sus tipos de salida y entrada a mano, y la unión de nodos de escena se resuelve en diferido con `z.lazy`. El resto de los tipos se infiere del esquema.
- **Campos desconocidos:** se usan objetos Zod comunes (tipos estrictos en el código) y, después de validar, `restoreUnknownFields` vuelve a copiar desde el JSON original las claves que el esquema no conoce. Nunca copia `__proto__`, `constructor` ni `prototype`. El modelo de `core` también las conserva al aplicar parches.
- **JSON Schema:** se genera con `z.toJSONSchema` (draft 2020-12, modo entrada: lo que tiene valor por defecto es opcional) con nombres propios para cada definición. Un test compara el archivo publicado con el generado (`toMatchFileSnapshot`) y lo valida con Ajv contra los ejemplos; `pnpm test -u` lo regenera.
- **Errores:** los mensajes de Zod usan su locale en español, pasada en cada validación sin tocar la configuración global de quien use el SDK. Cada problema tiene un código estable.
- **Ejemplos:** `packages/format/fixtures/` se exporta como `@oblicua-canvas/format/fixtures/*` para que todos los paquetes usen los mismos documentos de prueba.

## Consecuencias

- Agregar un tipo de nodo contenedor requiere actualizar sus tipos escritos a mano además del esquema.
- El JSON Schema no prohíbe propiedades adicionales (`additionalProperties` queda abierto), coherente con la compatibilidad hacia adelante; por eso un error de tipeo en un archivo editado a mano no se detecta como error.
