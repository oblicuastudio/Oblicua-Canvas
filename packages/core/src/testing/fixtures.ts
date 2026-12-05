import { type OblikFile, parseOblik } from '@oblik/format';
import ejemplo from '@oblik/format/fixtures/ejemplo.oblik.json';

/** El documento de ejemplo del formato, ya validado. */
export function exampleFile(): OblikFile {
  const result = parseOblik(ejemplo);
  if (!result.ok) throw new Error(`El ejemplo no es válido: ${JSON.stringify(result.issues)}`);
  return result.file;
}
