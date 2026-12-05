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
    expect(packageOf('@oblik/core')).toBe('@oblik/core');
    expect(packageOf('@oblik/ui/styles.css')).toBe('@oblik/ui');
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
      import { a } from '@oblik/core';
      import type { B } from "@oblik/format";
      import './estilos.css';
      export * from './locales';
      const c = await import('../locales/es.po');
    `;
    expect(scanImports(source)).toEqual([
      '@oblik/core',
      '@oblik/format',
      './estilos.css',
      './locales',
      '../locales/es.po',
    ]);
  });
});

describe('findViolations', () => {
  const rules = {
    '@oblik/format': [],
    '@oblik/core': ['@oblik/format'],
    '@oblik/web': '*',
  } as const;

  it('acepta un grafo que respeta las reglas', () => {
    const packages = [
      pkg({ name: '@oblik/format' }),
      pkg({
        name: '@oblik/core',
        deps: ['@oblik/format', 'zod'],
        imports: [{ file: 'core/a.ts', specifier: '@oblik/format', escapesPackage: false }],
      }),
      pkg({ name: '@oblik/web', deps: ['@oblik/core'], lib: ['ES2024', 'DOM'] }),
    ];
    expect(findViolations(packages, rules, ['@oblik/core'])).toEqual([]);
  });

  it('rechaza dependencias internas no permitidas', () => {
    const packages = [pkg({ name: '@oblik/format', deps: ['@oblik/core'] })];
    expect(findViolations(packages, rules, [])).toEqual([
      '@oblik/format no puede depender de @oblik/core (permitidas: ninguna)',
    ]);
  });

  it('rechaza imports internos que no están declarados', () => {
    const packages = [
      pkg({
        name: '@oblik/core',
        imports: [{ file: 'core/a.ts', specifier: '@oblik/format', escapesPackage: false }],
      }),
    ];
    expect(findViolations(packages, rules, [])).toEqual([
      'core/a.ts: importa @oblik/format sin declararlo en package.json',
    ]);
  });

  it('rechaza imports relativos que salen del paquete', () => {
    const packages = [
      pkg({
        name: '@oblik/core',
        imports: [{ file: 'core/a.ts', specifier: '../../ui/src', escapesPackage: true }],
      }),
    ];
    expect(findViolations(packages, rules, [])).toHaveLength(1);
  });

  it('rechaza DOM en paquetes que deben funcionar sin él', () => {
    const packages = [pkg({ name: '@oblik/core', lib: ['ES2024', 'DOM'] })];
    expect(findViolations(packages, rules, ['@oblik/core'])).toEqual([
      '@oblik/core tiene que funcionar sin DOM, pero su tsconfig incluye DOM',
    ]);
  });

  it('exige reglas para cada paquete nuevo', () => {
    expect(findViolations([pkg({ name: '@oblik/nuevo' })], rules, [])).toEqual([
      '@oblik/nuevo: no tiene reglas de dependencias en tools/lib/boundaries.ts',
    ]);
  });
});
