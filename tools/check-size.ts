/**
 * Controla el peso de la carga inicial del editor web contra el presupuesto de
 * tools/budgets.json (ADR 0015). Lo que se carga en diferido se informa aparte.
 * Requiere `pnpm build` antes.
 * Uso: pnpm check:size
 */
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, posix, relative, resolve, sep } from 'node:path';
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

/**
 * Carga inicial: lo que pide `index.html` (la entrada y su CSS) y lo que esos módulos importan
 * de forma estática, recursivamente. Lo que se pide con `import()` (PDF, idiomas, sync, el
 * catálogo de fuentes…) se baja después, cuando hace falta: se informa aparte, sin presupuesto.
 */
function initialFiles(): Set<string> {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const queue = [...html.matchAll(/(?:src|href)="\/([^"]+\.(?:js|css))"/g)].map(
    (match) => match[1] as string,
  );
  const files = new Set<string>(['index.html']);
  // `import{a}from"./x.js"` o `import"./x.js"`; no `import("./x.js")`, que es en diferido.
  const staticImport = /\bimport\s*(?:[^"'()]*?from\s*)?["'](\.{1,2}\/[^"']+\.js)["']/g;
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (files.has(file)) continue;
    files.add(file);
    if (!file.endsWith('.js')) continue;
    const code = readFileSync(join(dist, file), 'utf8');
    for (const match of code.matchAll(staticImport)) {
      queue.push(posix.normalize(posix.join(posix.dirname(file), match[1] as string)));
    }
  }
  return files;
}

const initial = initialFiles();
const totals = { app: 0, deferred: 0, wasm: 0, deferredWasm: 0, fonts: 0 };

/**
 * WASM que se baja solo al usar una función puntual, no al abrir el editor: QuickJS, al correr
 * el primer plugin (ADR 0043). Se informa aparte, como el JS diferido.
 */
const DEFERRED_WASM = [/^assets\/emscripten-module-[\w-]+\.wasm$/];
for (const file of walk(dist)) {
  const extension = extname(file);
  if (extension === '.map') continue;
  if (extension === '.woff2' || extension === '.woff') {
    totals.fonts += readFileSync(file).byteLength;
    continue;
  }
  const { brotli } = compressedSize(readFileSync(file));
  const path = relative(dist, file).split(sep).join('/');
  if (extension === '.wasm') {
    if (DEFERRED_WASM.some((pattern) => pattern.test(path))) totals.deferredWasm += brotli;
    else totals.wasm += brotli;
  } else if (['.js', '.css', '.html'].includes(extension)) {
    if (initial.has(path)) totals.app += brotli;
    else totals.deferred += brotli;
  }
}

const rows = [
  { label: 'App inicial (JS + CSS + HTML)', size: totals.app, budget: budgets.appBrotliKiB },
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
    `  ${over ? '✗' : '✓'} ${label.padEnd(30)} ${kib(size).padStart(12)} de ${budget} KiB (${percent} %)`,
  );
}
console.log(`  · En diferido (import(): PDF, idiomas, sync…): ${kib(totals.deferred)}`);
console.log(`  · WASM en diferido (QuickJS de los plugins): ${kib(totals.deferredWasm)}`);
console.log(`  · Fuentes (woff2, se bajan solo los rangos usados): ${kib(totals.fonts)} en total`);

if (failed) {
  console.error('\nEl build supera el presupuesto de carga.');
  process.exit(1);
}
console.log('\nTamaño: OK');
