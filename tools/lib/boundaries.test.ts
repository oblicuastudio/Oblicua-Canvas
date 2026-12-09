import { describe, expect, it } from 'vitest';
import { findViolations, packageOf, scanImports, type WorkspacePackage } from './boundaries.ts';

const pkg = (overrides: Partial<WorkspacePackage> & { name: string }): WorkspacePackage => ({
  deps: [],
  lib: ['ES2024'],
  imports: [],
  ...overrides,
});

describe('packageOf', () => {
  it('obtiene el nombre del paquete de un import', () => {
    expect(packageOf('@oblicua-canvas/core')).toBe('@oblicua-canvas/core');
    expect(packageOf('@oblicua-canvas/ui/styles.css')).toBe('@oblicua-canvas/ui');
    expect(packageOf('react-dom/client')).toBe('react-dom');
  });

  it('ignora imports relativos y de Node', () => {
    expect(packageOf('./a')).toBeUndefined();
    expect(packageOf('../b/c')).toBeUndefined();
    expect(packageOf('node:fs')).toBeUndefined();
  });
});

describe('scanImports', () => {
  it('encuentra imports estáticos, de tipos, dinámicos, de efecto y reexportaciones', () => {
    const source = `
      import { a } from '@oblicua-canvas/core';
      import type { B } from "@oblicua-canvas/format";
      import './estilos.css';
      export * from './locales';
      const c = await import('../locales/es.po');
    `;
    expect(scanImports(source)).toEqual([
      '@oblicua-canvas/core',
      '@oblicua-canvas/format',
      './estilos.css',
      './locales',
      '../locales/es.po',
    ]);
  });
});

describe('findViolations', () => {
  const rules = {
    '@oblicua-canvas/format': [],
    '@oblicua-canvas/core': ['@oblicua-canvas/format'],
    '@oblicua-canvas/web': '*',
  } as const;

  it('acepta un grafo que respeta las reglas', () => {
    const packages = [
      pkg({ name: '@oblicua-canvas/format' }),
      pkg({
        name: '@oblicua-canvas/core',
        deps: ['@oblicua-canvas/format', 'zod'],
        imports: [
          { file: 'core/a.ts', specifier: '@oblicua-canvas/format', escapesPackage: false },
        ],
      }),
      pkg({ name: '@oblicua-canvas/web', deps: ['@oblicua-canvas/core'], lib: ['ES2024', 'DOM'] }),
    ];
    expect(findViolations(packages, rules, ['@oblicua-canvas/core'])).toEqual([]);
  });

  it('rechaza dependencias internas no permitidas', () => {
    const packages = [pkg({ name: '@oblicua-canvas/format', deps: ['@oblicua-canvas/core'] })];
    expect(findViolations(packages, rules, [])).toEqual([
      '@oblicua-canvas/format no puede depender de @oblicua-canvas/core (permitidas: ninguna)',
    ]);
  });

  it('rechaza imports internos que no están declarados', () => {
    const packages = [
      pkg({
        name: '@oblicua-canvas/core',
        imports: [
          { file: 'core/a.ts', specifier: '@oblicua-canvas/format', escapesPackage: false },
        ],
      }),
    ];
    expect(findViolations(packages, rules, [])).toEqual([
      'core/a.ts: importa @oblicua-canvas/format sin declararlo en package.json',
    ]);
  });

  it('rechaza imports relativos que salen del paquete', () => {
    const packages = [
      pkg({
        name: '@oblicua-canvas/core',
        imports: [{ file: 'core/a.ts', specifier: '../../ui/src', escapesPackage: true }],
      }),
    ];
    expect(findViolations(packages, rules, [])).toHaveLength(1);
  });

  it('rechaza DOM en paquetes que deben funcionar sin él', () => {
    const packages = [pkg({ name: '@oblicua-canvas/core', lib: ['ES2024', 'DOM'] })];
    expect(findViolations(packages, rules, ['@oblicua-canvas/core'])).toEqual([
      '@oblicua-canvas/core tiene que funcionar sin DOM, pero su tsconfig incluye DOM',
    ]);
  });

  it('exige reglas para cada paquete nuevo', () => {
    expect(findViolations([pkg({ name: '@oblicua-canvas/nuevo' })], rules, [])).toEqual([
      '@oblicua-canvas/nuevo: no tiene reglas de dependencias en tools/lib/boundaries.ts',
    ]);
  });
});
