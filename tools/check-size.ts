/**
 * Controla el peso del build del editor web contra el presupuesto de tools/budgets.json.
 * Requiere `pnpm build` antes.
 * Uso: pnpm check:size
 */
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { compressedSize, kib, walk } from './lib/sizes.ts';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'apps/web/dist');

if (!existsSync(dist)) {
  console.error('No existe apps/web/dist: corre `pnpm build` antes de `pnpm check:size`.');
  process.exit(1);
}

const budgets = (
  JSON.parse(readFileSync(join(root, 'tools/budgets.json'), 'utf8')) as {
    web: { appBrotliKiB: number; wasmBrotliKiB: number; totalBrotliKiB: number };
  }
).web;

const totals = { app: 0, wasm: 0, fonts: 0 };
for (const file of walk(dist)) {
  const extension = extname(file);
  if (extension === '.map') continue;
  if (extension === '.woff2' || extension === '.woff') {
    totals.fonts += readFileSync(file).byteLength;
    continue;
  }
  const { brotli } = compressedSize(readFileSync(file));
  if (extension === '.wasm') totals.wasm += brotli;
  else if (['.js', '.css', '.html'].includes(extension)) totals.app += brotli;
}

const rows = [
  { label: 'App (JS + CSS + HTML)', size: totals.app, budget: budgets.appBrotliKiB },
  { label: 'WASM', size: totals.wasm, budget: budgets.wasmBrotliKiB },
  { label: 'Total', size: totals.app + totals.wasm, budget: budgets.totalBrotliKiB },
];

let failed = false;
console.log('Peso del editor web (brotli):');
for (const { label, size, budget } of rows) {
  const over = size > budget * 1024;
  failed ||= over;
  const percent = Math.round((size / (budget * 1024)) * 100);
  console.log(
    `  ${over ? '✗' : '✓'} ${label.padEnd(22)} ${kib(size).padStart(12)} de ${budget} KiB (${percent} %)`,
  );
}
console.log(`  · Fuentes (woff2, se bajan solo los rangos usados): ${kib(totals.fonts)} en total`);

if (failed) {
  console.error('\nEl build supera el presupuesto de carga.');
  process.exit(1);
}
console.log('\nTamaño: OK');
