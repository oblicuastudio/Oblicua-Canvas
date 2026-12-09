/**
 * Manifiesto de un plugin (`manifest.json`), versión 1 de la API.
 *
 * Se valida a mano (sin Zod) para que el paquete solo dependa del núcleo y el formato.
 */

/** Versión de la API de plugins que implementa este paquete. */
export const PLUGIN_API_VERSION = '1';

/**
 * Hasta dónde llega el plugin:
 * - `page`: solo la página actual (leer, crear, cambiar y borrar dentro de ella).
 * - `document`: todo el documento, incluidas las páginas.
 */
export type PluginAccess = 'page' | 'document';

export interface PluginManifest {
  /** Identificador estable, en minúsculas: `empresa.nombre` (letras, números, `.`, `-`). */
  readonly id: string;
  readonly name: string;
  /** Versión del plugin (texto libre; se recomienda semver). */
  readonly version: string;
  /** Versión de la API que usa. Hoy solo `"1"`. */
  readonly api: string;
  /** Archivo del código que corre en el sandbox, relativo al manifiesto. */
  readonly main: string;
  /** Archivo HTML de la interfaz (opcional), relativo al manifiesto. */
  readonly ui?: string;
  readonly description?: string;
  readonly author?: string;
  readonly access: PluginAccess;
  /**
   * Dominios a los que puede conectarse la interfaz (`https://api.ejemplo.com`). Vacío: sin red.
   * Se aplican con la CSP del marco de la interfaz.
   */
  readonly network: readonly string[];
}

export class ManifestError extends Error {
  override readonly name = 'ManifestError';
}

const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const FILE = /^(?!\/)(?!.*\.\.)[\w./-]+$/;
const DOMAIN = /^https:\/\/(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d{1,5})?$/;

function text(value: unknown, field: string, max = 200): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ManifestError(`Falta "${field}" en el manifiesto, o no es un texto`);
  }
  if (value.length > max) throw new ManifestError(`"${field}" es demasiado largo`);
  return value;
}

function optionalText(value: unknown, field: string, max = 2000): string | undefined {
  return value === undefined ? undefined : text(value, field, max);
}

function file(value: unknown, field: string): string {
  const path = text(value, field);
  if (!FILE.test(path)) throw new ManifestError(`"${field}" tiene que ser una ruta relativa`);
  return path;
}

/** Valida un manifiesto (por ejemplo, el resultado de `JSON.parse`). */
export function parseManifest(input: unknown): PluginManifest {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ManifestError('El manifiesto tiene que ser un objeto JSON');
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, 'id', 100);
  if (!ID.test(id)) {
    throw new ManifestError(`"id" solo admite minúsculas, números, "." y "-" (llegó "${id}")`);
  }
  const api = raw.api === undefined ? PLUGIN_API_VERSION : String(raw.api);
  if (api !== PLUGIN_API_VERSION) {
    throw new ManifestError(
      `El plugin pide la API ${api}; esta versión de Oblicua Canvas tiene la 1`,
    );
  }
  const access = raw.access ?? 'page';
  if (access !== 'page' && access !== 'document') {
    throw new ManifestError('"access" tiene que ser "page" o "document"');
  }
  const network = raw.network ?? [];
  if (!Array.isArray(network)) throw new ManifestError('"network" tiene que ser una lista');
  for (const domain of network) {
    if (typeof domain !== 'string' || !DOMAIN.test(domain)) {
      throw new ManifestError(
        `Dominio inválido en "network": ${String(domain)} (se espera https://dominio)`,
      );
    }
  }
  const ui = raw.ui === undefined ? undefined : file(raw.ui, 'ui');
  const description = optionalText(raw.description, 'description');
  const author = optionalText(raw.author, 'author', 200);
  return {
    id,
    name: text(raw.name, 'name', 100),
    version: text(raw.version ?? '0.0.0', 'version', 50),
    api,
    main: file(raw.main, 'main'),
    access,
    network: [...network] as string[],
    ...(ui === undefined ? {} : { ui }),
    ...(description === undefined ? {} : { description }),
    ...(author === undefined ? {} : { author }),
  };
}

/** Un plugin listo para correr: el manifiesto con el código y la interfaz ya leídos. */
export interface PluginBundle {
  readonly manifest: PluginManifest;
  readonly code: string;
  readonly ui?: string;
}

/** Límite de tamaño del código y de la interfaz de un plugin. */
export const MAX_PLUGIN_FILE = 2 * 1024 * 1024;

/**
 * Arma un plugin a partir de sus archivos (ruta relativa → contenido). Busca `manifest.json`
 * y los archivos que nombra.
 */
export function bundleFromFiles(files: ReadonlyMap<string, string>): PluginBundle {
  const manifestText = files.get('manifest.json');
  if (manifestText === undefined) throw new ManifestError('Falta el archivo manifest.json');
  let json: unknown;
  try {
    json = JSON.parse(manifestText);
  } catch {
    throw new ManifestError('manifest.json no es un JSON válido');
  }
  const manifest = parseManifest(json);
  const read = (path: string): string => {
    const content = files.get(path);
    if (content === undefined) throw new ManifestError(`Falta el archivo ${path}`);
    if (content.length > MAX_PLUGIN_FILE) throw new ManifestError(`${path} pesa más de 2 MB`);
    return content;
  };
  const code = read(manifest.main);
  return manifest.ui === undefined ? { manifest, code } : { manifest, code, ui: read(manifest.ui) };
}
