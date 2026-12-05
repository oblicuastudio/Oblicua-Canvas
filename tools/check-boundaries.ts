/**
 * Verifica los límites entre paquetes: dependencias permitidas, imports declarados,
 * imports relativos que no salgan del paquete y paquetes sin DOM.
 * Uso: pnpm check:boundaries
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  findViolations,
  type ImportRef,
  scanImports,
  type WorkspacePackage,
} from './lib/boundaries.ts';

const root = resolve(import.meta.dirname, '..');

function subdirectories(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(dir, entry.name));
}

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function loadPackage(dir: string): WorkspacePackage {
  const manifest = readJson(join(dir, 'package.json'));
  const deps = ['dependencies', 'devDependencies', 'peerDependencies'].flatMap((field) =>
    Object.keys((manifest[field] as Record<string, string> | undefined) ?? {}),
  );
  const tsconfig = readJson(join(dir, 'tsconfig.json'));
  const lib = ((tsconfig.compilerOptions as { lib?: string[] } | undefined)?.lib ?? []).slice();
  const imports: ImportRef[] = sourceFiles(join(dir, 'src')).flatMap((file) =>
    scanImports(readFileSync(file, 'utf8')).map((specifier) => ({
      file: relative(root, file),
      specifier,
      escapesPackage:
        specifier.startsWith('.') && !resolve(dirname(file), specifier).startsWith(dir + sep),
    })),
  );
  return { name: String(manifest.name), deps, lib, imports };
}

const packages = ['packages', 'apps']
  .flatMap((group) => subdirectories(join(root, group)))
  .filter((dir) => existsSync(join(dir, 'package.json')))
  .map(loadPackage);

const violations = findViolations(packages);

if (violations.length > 0) {
  console.error(`Límites entre paquetes: ${violations.length} problema(s)\n`);
  for (const violation of violations) console.error(`  ✗ ${violation}`);
  process.exit(1);
}

const imports = packages.reduce((total, pkg) => total + pkg.imports.length, 0);
console.log(
  `Límites entre paquetes: OK (${packages.length} paquetes, ${imports} imports revisados)`,
);
