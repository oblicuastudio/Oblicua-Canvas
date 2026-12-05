import { describe, expect, it } from 'vitest';
import { createId, sequentialIds } from './ids';

describe('ids', () => {
  it('genera ids de 12 caracteres base62', () => {
    for (let i = 0; i < 200; i++) expect(createId()).toMatch(/^[0-9A-Za-z]{12}$/);
  });

  it('no repite ids', () => {
    const ids = new Set(Array.from({ length: 10_000 }, createId));
    expect(ids.size).toBe(10_000);
  });

  it('el generador secuencial es determinista', () => {
    const next = sequentialIds('x');
    expect([next(), next(), next()]).toEqual(['x1', 'x2', 'x3']);
  });
});
