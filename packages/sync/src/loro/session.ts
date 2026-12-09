import { Session, type SessionOptions } from '@oblicua-canvas/core';
import { type Issue, type OblicuaFile, parseOblicua } from '@oblicua-canvas/format';
import { LoroDoc } from 'loro-crdt';
import { LoroBackend, type LoroBackendOptions } from './backend';
import { readFile, repairDocument, writeFile } from './document';

/** El documento guardado no se puede abrir (dañado o de una versión incompatible). */
export class DocumentLoadError extends Error {
  override readonly name = 'DocumentLoadError';
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    super(`No se pudo abrir el documento: ${issues.map((issue) => issue.message).join('; ')}`);
    this.issues = issues;
  }
}

export interface LoroSession {
  session: Session;
  backend: LoroBackend;
}

/** Documento Loro nuevo con el contenido de un archivo. */
export function loroFromFile(file: OblicuaFile): LoroDoc {
  const doc = new LoroDoc();
  writeFile(doc, file);
  return doc;
}

/** Lee el documento Loro como archivo validado. */
export function fileFromLoro(doc: LoroDoc): OblicuaFile {
  const raw = readFile(doc);
  if (!raw) {
    throw new DocumentLoadError([
      { code: 'invalid-structure', path: [], message: 'El documento no tiene contenido' },
    ]);
  }
  const result = parseOblicua(raw);
  if (!result.ok) throw new DocumentLoadError(result.issues);
  return result.file;
}

/** Abre una sesión de edición conectada a un documento Loro (reparándolo antes si hace falta). */
export function openLoroSession(
  doc: LoroDoc,
  options: SessionOptions &
    LoroBackendOptions & {
      /**
       * El archivo con el que se acaba de crear `doc` (`loroFromFile`): ya está validado, así
       * que no hace falta repararlo ni volver a leerlo de Loro.
       */
      file?: OblicuaFile;
    } = {},
): LoroSession {
  let file = options.file;
  if (!file) {
    repairDocument(doc);
    file = fileFromLoro(doc);
  }
  const backend = new LoroBackend(doc, { onError: options.onError });
  const session = Session.fromFile(file, { ...options, backend });
  return { session, backend };
}
