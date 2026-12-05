/**
 * Mide el peso de los módulos WASM de las dependencias pesadas (CanvasKit, Loro, Taffy),
 * crudo y comprimido. Sirve para fijar el presupuesto de carga inicial.
 * Uso: pnpm measure:wasm
 */
import { readFileSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { compressedSize, mib, walk } from './lib/sizes.ts';

const root = resolve(import.meta.dirname, '..');

const targets = [
  { name: 'canvaskit-wasm', from: 'packages/renderer' },
  { name: 'loro-crdt', from: 'packages/sync' },
  { name: 'taffy-layout', from: 'packages/layout' },
];

console.log('| Paquete | Archivo | Crudo | gzip | brotli |');
console.log('|---|---|---|---|---|');
for (const { name, from } of targets) {
  const dir = realpathSync(join(root, from, 'node_modules', name));
  const version = (
    JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string }
  ).version;
  for (const file of walk(dir).filter((path) => path.endsWith('.wasm'))) {
    const size = compressedSize(readFileSync(file));
    const shown = relative(dir, file).replaceAll('\\', '/');
    console.log(
      `| ${name} ${version} | ${shown} | ${mib(size.raw)} | ${mib(size.gzip)} | ${mib(size.brotli)} |`,
    );
  }
}
