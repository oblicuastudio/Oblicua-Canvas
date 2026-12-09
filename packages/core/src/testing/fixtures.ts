import { type OblicuaFile, parseOblicua } from '@oblicua-canvas/format';
import ejemplo from '@oblicua-canvas/format/fixtures/ejemplo.ocanvas.json';

/** El documento de ejemplo del formato, ya validado. */
export function exampleFile(): OblicuaFile {
  const result = parseOblicua(ejemplo);
  if (!result.ok) throw new Error(`El ejemplo no es válido: ${JSON.stringify(result.issues)}`);
  return result.file;
}
