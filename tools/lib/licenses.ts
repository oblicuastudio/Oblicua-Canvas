/**
 * Política de licencias de dependencias (docs/arquitectura.md §7).
 */

/** Licencias permisivas aceptadas para cualquier dependencia. */
export const PERMISSIVE: ReadonlySet<string> = new Set([
  'MIT',
  'MIT-0',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'Zlib',
  'Unicode-3.0',
  'Unicode-DFS-2016',
  'BSL-1.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'Python-2.0',
]);

/** Licencias de fuentes tipográficas: válidas solo para paquetes de fuentes. */
export const FONT_LICENSES: ReadonlySet<string> = new Set(['OFL-1.1']);

export function isFontPackage(name: string): boolean {
  return /^@fontsource(-variable)?\//.test(name);
}

export interface LicenseException {
  /** Nombre exacto, o prefijo terminado en `*` (por ejemplo, binarios por plataforma). */
  package: string;
  license: string;
  reason: string;
  status: 'aprobada' | 'pendiente';
}

export interface PackageLicense {
  name: string;
  license: string;
  versions: readonly string[];
  production: boolean;
}

export type Verdict =
  | { kind: 'ok' }
  | { kind: 'exception'; exception: LicenseException }
  | { kind: 'rejected'; reason: string };

/**
 * Evalúa una expresión SPDX (`MIT`, `MIT OR Apache-2.0`, `(A AND B)`, `X WITH excepción`).
 * Una expresión mal formada se considera no permitida.
 */
export function satisfies(expression: string, isAllowed: (id: string) => boolean): boolean {
  const tokens = expression.replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').trim().split(/\s+/);
  let index = 0;
  const peek = () => tokens[index]?.toUpperCase();

  const parseAtom = (): boolean => {
    const token = tokens[index++];
    if (token === undefined || token === ')') throw new Error('expresión SPDX inválida');
    if (token === '(') {
      const value = parseOr();
      if (tokens[index++] !== ')') throw new Error('falta un paréntesis');
      return value;
    }
    if (peek() === 'WITH') index += 2;
    return isAllowed(token);
  };

  const parseAnd = (): boolean => {
    let value = parseAtom();
    while (peek() === 'AND') {
      index++;
      const right = parseAtom();
      value = value && right;
    }
    return value;
  };

  function parseOr(): boolean {
    let value = parseAnd();
    while (peek() === 'OR') {
      index++;
      const right = parseAnd();
      value = value || right;
    }
    return value;
  }

  try {
    const value = parseOr();
    return index === tokens.length && value;
  } catch {
    return false;
  }
}

export function matchesPackage(pattern: string, name: string): boolean {
  return pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : pattern === name;
}

export function evaluate(pkg: PackageLicense, exceptions: readonly LicenseException[]): Verdict {
  const exception = exceptions.find(
    (candidate) => matchesPackage(candidate.package, pkg.name) && candidate.license === pkg.license,
  );
  if (exception) return { kind: 'exception', exception };

  const allowed = (id: string) =>
    PERMISSIVE.has(id) || (FONT_LICENSES.has(id) && isFontPackage(pkg.name));
  if (satisfies(pkg.license, allowed)) return { kind: 'ok' };

  const scope = pkg.production ? 'producción' : 'desarrollo';
  return {
    kind: 'rejected',
    reason: `${pkg.name}@${pkg.versions.join('/')} (${scope}) tiene licencia "${pkg.license}", fuera de la política`,
  };
}
