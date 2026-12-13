/**
 * Gancho de resolución para correr el servidor con Node sin compilar (ADR 0071): los paquetes
 * del repositorio (`@oblicua-canvas/mcp` y lo que usa) importan sus archivos sin extensión, como
 * se usa con un empaquetador. Este gancho prueba `.ts` y `/index.ts` cuando Node no encuentra
 * un import relativo. Se carga antes que todo: `node --import ./src/resolve-ts.ts src/node.ts`.
 */
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../');
      if (!relative || /\.[cm]?[jt]sx?$/.test(specifier)) throw error;
      for (const suffix of ['.ts', '/index.ts']) {
        try {
          return nextResolve(specifier + suffix, context);
        } catch {
          // Se prueba el siguiente.
        }
      }
      throw error;
    }
  },
});
