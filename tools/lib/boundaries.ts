/**
 * Reglas de dependencias entre paquetes del monorepo (docs/arquitectura.md §3.2).
 * Cada paquete solo puede depender de los que figuran en su lista. `*` = sin restricción.
 */
export const RULES: Readonly<Record<string, readonly string[] | '*'>> = {
  '@oblicua-canvas/format': [],
  '@oblicua-canvas/core': ['@oblicua-canvas/format'],
  '@oblicua-canvas/sync': ['@oblicua-canvas/core', '@oblicua-canvas/format'],
  '@oblicua-canvas/layout': ['@oblicua-canvas/core', '@oblicua-canvas/format'],
  '@oblicua-canvas/vector': ['@oblicua-canvas/core', '@oblicua-canvas/format'],
  '@oblicua-canvas/renderer': [
    '@oblicua-canvas/core',
    '@oblicua-canvas/format',
    '@oblicua-canvas/vector',
  ],
  '@oblicua-canvas/export': [
    '@oblicua-canvas/core',
    '@oblicua-canvas/format',
    '@oblicua-canvas/layout',
    '@oblicua-canvas/renderer',
    '@oblicua-canvas/vector',
  ],
  '@oblicua-canvas/plugin-api': ['@oblicua-canvas/core', '@oblicua-canvas/format'],
  '@oblicua-canvas/import-web': [
    '@oblicua-canvas/core',
    '@oblicua-canvas/format',
    '@oblicua-canvas/vector',
  ],
  // El MCP lee el documento de una sala (ADR 0071).
  // En sus pruebas, también el motor de auto-layout.
  '@oblicua-canvas/mcp': [
    '@oblicua-canvas/core',
    '@oblicua-canvas/format',
    '@oblicua-canvas/sync',
    '@oblicua-canvas/layout',
    '@oblicua-canvas/export',
  ],
  '@oblicua-canvas/ui': [],
  '@oblicua-canvas/i18n': [],
  '@oblicua-canvas/web': '*',
  // El servidor de sincronización no usa nada del editor; solo el MCP (ADR 0071) y, en sus
  // pruebas, el formato y la sincronización para armar una sala de ejemplo.
  '@oblicua-canvas/sync-server': [
    '@oblicua-canvas/mcp',
    '@oblicua-canvas/layout',
    '@oblicua-canvas/format',
    '@oblicua-canvas/sync',
  ],
};

/**
 * Paquetes que tienen que funcionar sin DOM (en Node, en un Worker o en tests). `export` no
 * está: usa el renderer, que declara los tipos del `<canvas>` (aunque los dos corren en Node).
 */
export const DOM_FREE: readonly string[] = [
  '@oblicua-canvas/format',
  '@oblicua-canvas/core',
  '@oblicua-canvas/sync',
  '@oblicua-canvas/layout',
  '@oblicua-canvas/vector',
  '@oblicua-canvas/plugin-api',
  '@oblicua-canvas/import-web',
  '@oblicua-canvas/mcp',
];

const INTERNAL_SCOPE = '@oblicua-canvas/';

export interface ImportRef {
  file: string;
  specifier: string;
  /** El import relativo apunta fuera de la carpeta del paquete. */
  escapesPackage: boolean;
}

export interface WorkspacePackage {
  name: string;
  deps: readonly string[];
  lib: readonly string[];
  imports: readonly ImportRef[];
}

/** Nombre del paquete de un import (`@a/b/c` → `@a/b`); `undefined` si es relativo o de Node. */
export function packageOf(specifier: string): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) {
    return undefined;
  }
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** Extrae los módulos importados por un archivo fuente (estáticos, dinámicos y de efecto). */
export function scanImports(source: string): string[] {
  const pattern =
    /(?:import|export)\s+(?:type\s+)?[^'"]*?\sfrom\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;
  const found: string[] = [];
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1] ?? match[2] ?? match[3];
    if (specifier) found.push(specifier);
  }
  return found;
}

export function findViolations(
  packages: readonly WorkspacePackage[],
  rules: Readonly<Record<string, readonly string[] | '*'>> = RULES,
  domFree: readonly string[] = DOM_FREE,
): string[] {
  const violations: string[] = [];

  for (const pkg of packages) {
    const allowed = rules[pkg.name];
    if (allowed === undefined) {
      violations.push(`${pkg.name}: no tiene reglas de dependencias en tools/lib/boundaries.ts`);
      continue;
    }

    const internalDeps = pkg.deps.filter((dep) => dep.startsWith(INTERNAL_SCOPE));
    if (allowed !== '*') {
      for (const dep of internalDeps) {
        if (!allowed.includes(dep)) {
          violations.push(
            `${pkg.name} no puede depender de ${dep} (permitidas: ${allowed.join(', ') || 'ninguna'})`,
          );
        }
      }
    }

    for (const ref of pkg.imports) {
      if (ref.escapesPackage) {
        violations.push(
          `${ref.file}: el import relativo "${ref.specifier}" sale del paquete; importa por nombre de paquete`,
        );
      }
      const target = packageOf(ref.specifier);
      if (
        target?.startsWith(INTERNAL_SCOPE) &&
        target !== pkg.name &&
        !internalDeps.includes(target)
      ) {
        violations.push(`${ref.file}: importa ${target} sin declararlo en package.json`);
      }
    }

    if (domFree.includes(pkg.name)) {
      const domLibs = pkg.lib.filter((lib) => lib.toUpperCase().startsWith('DOM'));
      if (domLibs.length > 0) {
        violations.push(
          `${pkg.name} tiene que funcionar sin DOM, pero su tsconfig incluye ${domLibs.join(', ')}`,
        );
      }
    }
  }

  return violations;
}
