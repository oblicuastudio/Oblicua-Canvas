import { describe, expect, it } from 'vitest';
import minimo from '../fixtures/minimo.ocanvas.json';
import { parseOblicua } from './io';
import type { JsonObject } from './json';
import {
  compareVersions,
  MIGRATIONS,
  type Migration,
  MigrationError,
  migrate,
  parseVersion,
} from './migrations';

const chain: Migration[] = [
  { from: '0.8', to: '0.9', migrate: (file) => ({ ...file, formatVersion: '0.9', paso1: true }) },
  { from: '0.9', to: '1.0', migrate: (file) => ({ ...file, formatVersion: '1.0', paso2: true }) },
];
/** Las migraciones de prueba hasta 1.0 y después las reales, hasta la versión actual. */
const toCurrent: Migration[] = [...chain, ...MIGRATIONS];
const realSteps = MIGRATIONS.map((step) => `${step.from}→${step.to}`);

describe('migraciones reales', () => {
  it('un archivo 1.0 se abre en la versión actual sin cambios en el contenido', () => {
    const result = parseOblicua({ ...minimo, formatVersion: '1.0' });
    expect(result.ok && result.migrations).toEqual(realSteps);
  });
});

describe('ejemplo de la especificación', () => {
  it('la red vectorial de docs/formato es válida', () => {
    const result = parseOblicua({
      formatVersion: '1.0',
      document: {
        id: 'd',
        type: 'document',
        children: [
          {
            id: 'p',
            type: 'page',
            children: [
              {
                id: 'v',
                type: 'vector',
                size: { width: 100, height: 100 },
                network: {
                  vertices: [
                    { x: 0, y: 100 },
                    { x: 50, y: 0 },
                    { x: 100, y: 100 },
                  ],
                  segments: [
                    {
                      start: 0,
                      end: 1,
                      tangentStart: { x: 0, y: -40 },
                      tangentEnd: { x: -20, y: 0 },
                    },
                    { start: 1, end: 2 },
                    { start: 2, end: 0 },
                  ],
                  regions: [{ windingRule: 'nonzero', loops: [[0, 1, 2]] }],
                },
              },
            ],
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
  });
});

describe('versiones', () => {
  it('interpreta y compara versiones mayor.menor', () => {
    expect(parseVersion('1.10')).toEqual({ major: 1, minor: 10 });
    expect(parseVersion('1')).toBeUndefined();
    expect(parseVersion(1)).toBeUndefined();
    expect(compareVersions({ major: 1, minor: 2 }, { major: 1, minor: 10 })).toBeLessThan(0);
    expect(compareVersions({ major: 2, minor: 0 }, { major: 1, minor: 10 })).toBeGreaterThan(0);
  });
});

describe('migrate', () => {
  it('aplica la cadena completa en orden', () => {
    const { file, applied } = migrate({ formatVersion: '0.8' }, '1.0', chain);
    expect(applied).toEqual(['0.8→0.9', '0.9→1.0']);
    expect(file).toEqual({ formatVersion: '1.0', paso1: true, paso2: true });
  });

  it('no hace nada si el archivo ya está en la versión de destino', () => {
    expect(migrate({ formatVersion: '1.0' }, '1.0', chain).applied).toEqual([]);
  });

  it('falla si falta un paso', () => {
    expect(() => migrate({ formatVersion: '0.7' }, '1.0', chain)).toThrow(MigrationError);
  });

  it('falla si una migración no deja la versión que promete', () => {
    const broken: Migration[] = [{ from: '0.9', to: '1.0', migrate: (file) => file }];
    expect(() => migrate({ formatVersion: '0.9' }, '1.0', broken)).toThrow(/dejó la versión/);
  });

  it('parseOblicua migra archivos viejos e informa los pasos', () => {
    const old: JsonObject = { ...minimo, formatVersion: '0.8' };
    const result = parseOblicua(old, { migrations: toCurrent });
    expect(result.ok && result.migrations).toEqual(['0.8→0.9', '0.9→1.0', ...realSteps]);
  });

  it('parseOblicua informa una migración imposible sin lanzar', () => {
    const result = parseOblicua({ ...minimo, formatVersion: '0.5' }, { migrations: chain });
    expect(!result.ok && result.issues[0]?.code).toBe('migration-failed');
  });
});
