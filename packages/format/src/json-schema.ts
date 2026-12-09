import { z } from 'zod';
import { FORMAT_VERSION, OblicuaFile } from './schema/file';
import { registry } from './schema/primitives';

/**
 * JSON Schema (draft 2020-12) del archivo, generado desde el esquema Zod.
 * Describe lo que se acepta al leer: los campos con valor por defecto son opcionales.
 * Se publica en `packages/format/schema/` para validar archivos desde cualquier lenguaje.
 */
export function buildJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(OblicuaFile, {
    metadata: registry,
    target: 'draft-2020-12',
    io: 'input',
    cycles: 'ref',
    reused: 'inline',
  }) as Record<string, unknown>;
  return {
    ...schema,
    title: `Archivo Oblicua Canvas, formato ${FORMAT_VERSION}`,
  };
}
