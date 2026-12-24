import type { JsonObject } from './json';
import { FORMAT_VERSION } from './schema/file';

export interface FormatVersion {
  major: number;
  minor: number;
}

/** Una migración transforma un archivo de la versión `from` a la versión `to`. */
export interface Migration {
  from: string;
  to: string;
  migrate(file: JsonObject): JsonObject;
}

/**
 * Migraciones del formato, en orden. Vacía mientras el formato sea 1.0.
 * Cada cambio de versión mayor agrega una entrada.
 */
export const MIGRATIONS: readonly Migration[] = [
  // 1.1 solo agrega campos opcionales (imágenes, efectos, assets en línea).
  { from: '1.0', to: '1.1', migrate: (file) => ({ ...file, formatVersion: '1.1' }) },
  // 1.2 suma las máscaras y el nodo booleano: también son agregados.
  { from: '1.1', to: '1.2', migrate: (file) => ({ ...file, formatVersion: '1.2' }) },
  // 1.3 suma componentes e instancias.
  { from: '1.2', to: '1.3', migrate: (file) => ({ ...file, formatVersion: '1.3' }) },
  // 1.4 suma variantes y propiedades de componente.
  { from: '1.3', to: '1.4', migrate: (file) => ({ ...file, formatVersion: '1.4' }) },
  // 1.5 suma variables y estilos locales.
  { from: '1.4', to: '1.5', migrate: (file) => ({ ...file, formatVersion: '1.5' }) },
  // 1.6 suma auto-layout y constraints.
  { from: '1.5', to: '1.6', migrate: (file) => ({ ...file, formatVersion: '1.6' }) },
  // 1.7 suma el auto-layout en grilla.
  { from: '1.6', to: '1.7', migrate: (file) => ({ ...file, formatVersion: '1.7' }) },
  // 1.8 suma los comentarios.
  { from: '1.7', to: '1.8', migrate: (file) => ({ ...file, formatVersion: '1.8' }) },
  // 1.9 suma los componentes de código (`codeBindings`).
  { from: '1.8', to: '1.9', migrate: (file) => ({ ...file, formatVersion: '1.9' }) },
  // 1.10 suma el prototipado (`interactions`, `prototypeStart`).
  { from: '1.9', to: '1.10', migrate: (file) => ({ ...file, formatVersion: '1.10' }) },
  // 1.11 suma las secciones, el estado de página, las listas y los hipervínculos.
  { from: '1.10', to: '1.11', migrate: (file) => ({ ...file, formatVersion: '1.11' }) },
  // 1.12 suma la pizarra: el modo de la página, notas, formas con texto y conectores.
  { from: '1.11', to: '1.12', migrate: (file) => ({ ...file, formatVersion: '1.12' }) },
  // 1.13 suma las guías de los marcos (`layoutGuides`).
  { from: '1.12', to: '1.13', migrate: (file) => ({ ...file, formatVersion: '1.13' }) },
];

export function parseVersion(value: unknown): FormatVersion | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d+)\.(\d+)$/.exec(value);
  if (!match?.[1] || !match[2]) return undefined;
  return { major: Number(match[1]), minor: Number(match[2]) };
}

export function compareVersions(a: FormatVersion, b: FormatVersion): number {
  return a.major !== b.major ? a.major - b.major : a.minor - b.minor;
}

export class MigrationError extends Error {
  override readonly name = 'MigrationError';
}

/**
 * Aplica en cadena las migraciones necesarias hasta `target`.
 * Devuelve el archivo migrado y la lista de pasos aplicados ("0.9→1.0").
 */
export function migrate(
  file: JsonObject,
  target: string = FORMAT_VERSION,
  migrations: readonly Migration[] = MIGRATIONS,
): { file: JsonObject; applied: string[] } {
  const goal = parseVersion(target);
  if (!goal) throw new MigrationError(`Versión de destino inválida: "${target}"`);

  let current = file;
  const applied: string[] = [];
  for (;;) {
    const version = parseVersion(current.formatVersion);
    if (!version) throw new MigrationError('El archivo no tiene una versión de formato válida');
    if (compareVersions(version, goal) >= 0) return { file: current, applied };

    const step = migrations.find((migration) => migration.from === current.formatVersion);
    if (!step) {
      throw new MigrationError(
        `No hay una migración desde la versión ${String(current.formatVersion)} del formato`,
      );
    }
    current = step.migrate(current);
    if (current.formatVersion !== step.to) {
      throw new MigrationError(
        `La migración ${step.from}→${step.to} dejó la versión ${String(current.formatVersion)}`,
      );
    }
    applied.push(`${step.from}→${step.to}`);
  }
}
