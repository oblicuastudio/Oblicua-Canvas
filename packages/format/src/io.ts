import { z } from 'zod';
import type { Issue } from './issues';
import { isPlainObject, type JsonObject, restoreUnknownFields } from './json';
import {
  compareVersions,
  MIGRATIONS,
  type Migration,
  MigrationError,
  migrate,
  parseVersion,
} from './migrations';
import { FORMAT_VERSION, OblicuaFile } from './schema/file';
import { validateReferences } from './validate';

export type ParseResult =
  | {
      ok: true;
      file: OblicuaFile;
      /** Avisos que no impiden abrir el archivo (por ejemplo, versión menor más nueva). */
      warnings: Issue[];
      /** Migraciones aplicadas, por ejemplo `["0.9→1.0"]`. */
      migrations: string[];
    }
  | { ok: false; issues: Issue[] };

export interface ParseOptions {
  migrations?: readonly Migration[];
}

const spanish = z.locales.es();
const SUPPORTED = parseVersion(FORMAT_VERSION) as { major: number; minor: number };

function failure(code: Issue['code'], message: string, path: Issue['path'] = []): ParseResult {
  return { ok: false, issues: [{ code, path, message }] };
}

/** Lee un documento ya decodificado de JSON: versión, migraciones, esquema y referencias. */
export function parseOblicua(data: unknown, options: ParseOptions = {}): ParseResult {
  if (!isPlainObject(data)) {
    return failure('invalid-structure', 'El archivo tiene que ser un objeto JSON');
  }

  const version = parseVersion(data.formatVersion);
  if (!version) {
    return failure(
      'invalid-version',
      'Falta la versión del formato ("formatVersion": "mayor.menor")',
      ['formatVersion'],
    );
  }
  if (version.major > SUPPORTED.major) {
    return failure(
      'unsupported-version',
      `Este archivo usa la versión ${String(data.formatVersion)} del formato; esta versión de Oblicua Canvas lee hasta la ${FORMAT_VERSION}. Actualiza Oblicua Canvas para abrirlo.`,
      ['formatVersion'],
    );
  }

  const warnings: Issue[] = [];
  if (version.major === SUPPORTED.major && version.minor > SUPPORTED.minor) {
    warnings.push({
      code: 'newer-version',
      path: ['formatVersion'],
      message: `El archivo es de la versión ${String(data.formatVersion)} del formato, más nueva que la ${FORMAT_VERSION}. Se conservan los datos que esta versión no conoce.`,
    });
  }

  let input = data as JsonObject;
  let applied: string[] = [];
  if (compareVersions(version, SUPPORTED) < 0) {
    try {
      ({ file: input, applied } = migrate(input, FORMAT_VERSION, options.migrations ?? MIGRATIONS));
    } catch (error) {
      if (error instanceof MigrationError) return failure('migration-failed', error.message);
      throw error;
    }
  }

  const result = OblicuaFile.safeParse(input, { error: spanish.localeError });
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => ({
        code: 'invalid-structure',
        path: issue.path.map((part) => (typeof part === 'symbol' ? String(part) : part)),
        message: issue.message,
      })),
    };
  }

  const file = restoreUnknownFields(result.data, input);
  const referenceIssues = validateReferences(file.document);
  if (referenceIssues.length > 0) return { ok: false, issues: referenceIssues };

  return { ok: true, file, warnings, migrations: applied };
}

/** Lee el texto de un archivo `.ocanvas.json` (o el `document.json` de un `.ocanvas`). */
export function parseOblicuaJson(text: string, options: ParseOptions = {}): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return failure('invalid-json', `El archivo no es JSON válido: ${detail}`);
  }
  return parseOblicua(data, options);
}

/**
 * Escribe un documento como JSON legible (2 espacios, salto de línea final).
 * Conserva la versión del archivo si es una versión menor más nueva que la del SDK.
 */
export function serializeOblicuaJson(file: OblicuaFile): string {
  const version = parseVersion(file.formatVersion);
  const keepNewer =
    version && version.major === SUPPORTED.major && compareVersions(version, SUPPORTED) > 0;
  const formatVersion = keepNewer ? file.formatVersion : FORMAT_VERSION;
  return `${JSON.stringify({ ...file, formatVersion }, null, 2)}\n`;
}
