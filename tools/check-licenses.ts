/**
 * Verifica que todas las dependencias del monorepo cumplan la política de licencias.
 * Las excepciones viven en tools/license-exceptions.json y se informan en cada corrida.
 * Uso: pnpm check:licenses
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  evaluate,
  type LicenseException,
  type PackageLicense,
  type Verdict,
} from './lib/licenses.ts';

const root = resolve(import.meta.dirname, '..');

type LicenseReport = Record<string, { name: string; versions: string[] }[]>;

function listLicenses(production: boolean): LicenseReport {
  const command = `pnpm licenses list --json -r${production ? ' --prod' : ''}`;
  const output = execSync(command, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(output) as LicenseReport;
}

const all = listLicenses(false);
const productionNames = new Set(
  Object.values(listLicenses(true)).flatMap((entries) => entries.map((entry) => entry.name)),
);

const packages: PackageLicense[] = Object.entries(all).flatMap(([license, entries]) =>
  entries.map((entry) => ({
    name: entry.name,
    license,
    versions: entry.versions,
    production: productionNames.has(entry.name),
  })),
);

const exceptions = JSON.parse(
  readFileSync(join(root, 'tools/license-exceptions.json'), 'utf8'),
) as LicenseException[];

const verdicts = packages.map((pkg) => ({ pkg, verdict: evaluate(pkg, exceptions) }));
const rejected = verdicts.filter(
  (entry): entry is { pkg: PackageLicense; verdict: Extract<Verdict, { kind: 'rejected' }> } =>
    entry.verdict.kind === 'rejected',
);
const excepted = verdicts.filter((entry) => entry.verdict.kind === 'exception');

const byLicense = new Map<string, number>();
for (const { license } of packages) byLicense.set(license, (byLicense.get(license) ?? 0) + 1);
console.log(`Licencias de ${packages.length} dependencias:`);
for (const [license, count] of [...byLicense].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(4)}  ${license}`);
}

if (excepted.length > 0) {
  console.log('\nExcepciones registradas:');
  for (const { pkg, verdict } of excepted) {
    if (verdict.kind !== 'exception') continue;
    const mark = verdict.exception.status === 'aprobada' ? '✓' : '⚠ pendiente de aprobación';
    console.log(`  ${mark}  ${pkg.name} (${pkg.license})`);
  }
}

if (rejected.length > 0) {
  console.error(`\n${rejected.length} dependencia(s) fuera de la política:`);
  for (const { verdict } of rejected) console.error(`  ✗ ${verdict.reason}`);
  process.exit(1);
}

console.log('\nLicencias: OK');
