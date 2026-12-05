import { describe, expect, it } from 'vitest';
import { evaluate, type LicenseException, type PackageLicense, satisfies } from './licenses.ts';

const allow =
  (...ids: string[]) =>
  (id: string) =>
    ids.includes(id);

describe('satisfies', () => {
  it('evalúa licencias simples', () => {
    expect(satisfies('MIT', allow('MIT'))).toBe(true);
    expect(satisfies('GPL-3.0', allow('MIT'))).toBe(false);
  });

  it('con OR alcanza una opción permitida', () => {
    expect(satisfies('MIT OR Apache-2.0', allow('Apache-2.0'))).toBe(true);
    expect(satisfies('(GPL-2.0 OR MIT)', allow('MIT'))).toBe(true);
  });

  it('con AND exige todas', () => {
    expect(satisfies('MIT AND Zlib', allow('MIT', 'Zlib'))).toBe(true);
    expect(satisfies('MIT AND GPL-3.0', allow('MIT'))).toBe(false);
  });

  it('respeta paréntesis y precedencia de AND sobre OR', () => {
    expect(satisfies('GPL-3.0 OR MIT AND Zlib', allow('MIT', 'Zlib'))).toBe(true);
    expect(satisfies('(GPL-3.0 OR MIT) AND LGPL-2.1', allow('MIT'))).toBe(false);
  });

  it('ignora la cláusula WITH', () => {
    expect(satisfies('Apache-2.0 WITH LLVM-exception', allow('Apache-2.0'))).toBe(true);
  });

  it('rechaza expresiones mal formadas o sin licencia declarada', () => {
    expect(satisfies('(MIT', allow('MIT'))).toBe(false);
    expect(satisfies('MIT OR', allow('MIT'))).toBe(false);
    expect(satisfies('SEE LICENSE IN LICENSE.md', allow('MIT'))).toBe(false);
    expect(satisfies('Unknown', allow('MIT'))).toBe(false);
  });
});

describe('evaluate', () => {
  const pkg = (name: string, license: string, production = true): PackageLicense => ({
    name,
    license,
    versions: ['1.0.0'],
    production,
  });

  it('acepta licencias permisivas', () => {
    expect(evaluate(pkg('react', 'MIT'), [])).toEqual({ kind: 'ok' });
    expect(evaluate(pkg('typescript', 'Apache-2.0', false), [])).toEqual({ kind: 'ok' });
  });

  it('acepta OFL solo en paquetes de fuentes', () => {
    expect(evaluate(pkg('@fontsource-variable/manrope', 'OFL-1.1'), [])).toEqual({ kind: 'ok' });
    expect(evaluate(pkg('una-libreria', 'OFL-1.1'), []).kind).toBe('rejected');
  });

  it('rechaza copyleft salvo que haya una excepción registrada', () => {
    expect(evaluate(pkg('lightningcss', 'MPL-2.0', false), []).kind).toBe('rejected');
    const exceptions: LicenseException[] = [
      { package: 'lightningcss', license: 'MPL-2.0', reason: 'build', status: 'pendiente' },
    ];
    expect(evaluate(pkg('lightningcss', 'MPL-2.0', false), exceptions)).toEqual({
      kind: 'exception',
      exception: exceptions[0],
    });
  });

  it('una excepción con comodín cubre los binarios por plataforma', () => {
    const exceptions: LicenseException[] = [
      { package: 'lightningcss-*', license: 'MPL-2.0', reason: 'build', status: 'pendiente' },
    ];
    expect(evaluate(pkg('lightningcss-linux-x64-gnu', 'MPL-2.0', false), exceptions).kind).toBe(
      'exception',
    );
    expect(evaluate(pkg('lightningcss', 'MPL-2.0', false), exceptions).kind).toBe('rejected');
  });

  it('una excepción no cubre un cambio de licencia', () => {
    const exceptions: LicenseException[] = [
      { package: 'lightningcss', license: 'MPL-2.0', reason: 'build', status: 'aprobada' },
    ];
    expect(evaluate(pkg('lightningcss', 'GPL-3.0', false), exceptions).kind).toBe('rejected');
  });
});
