import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import ejemplo from '../fixtures/ejemplo.ocanvas.json';
import minimo from '../fixtures/minimo.ocanvas.json';
import { cloneJson } from './json';
import { buildJsonSchema } from './json-schema';
import { FORMAT_VERSION } from './schema/file';

const schema = buildJsonSchema();

describe('JSON Schema publicado', () => {
  it('está al día con el esquema Zod (regenerar con `pnpm test -u`)', async () => {
    await expect(`${JSON.stringify(schema, null, 2)}\n`).toMatchFileSnapshot(
      `../schema/oblicua-canvas-${FORMAT_VERSION}.schema.json`,
    );
  });

  it('valida los documentos de ejemplo con un validador estándar', () => {
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
    expect(validate(minimo), JSON.stringify(validate.errors)).toBe(true);
    expect(validate(ejemplo), JSON.stringify(validate.errors)).toBe(true);
  });

  it('rechaza documentos inválidos con un validador estándar', () => {
    const validate = new Ajv2020({ strict: false }).compile(schema);
    const bad = cloneJson(ejemplo);
    const frame = bad.document.children[0]?.children?.[0];
    if (!frame?.fills) throw new Error('Falta el marco del ejemplo');
    frame.fills.push({ type: 'solid', color: { r: 2, g: 0, b: 0 } });
    expect(validate(bad)).toBe(false);
    expect(validate({ formatVersion: '1.0' })).toBe(false);
  });
});
