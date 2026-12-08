import { describe, expect, it } from 'vitest';
import minimo from '../fixtures/minimo.oblik.json';
import { parseOblik } from './io';
import { cloneJson } from './json';

const message = (id: string, body = 'Hola') => ({
  id,
  author: 'Ana',
  body,
  createdAt: '2026-12-08T12:00:00.000Z',
});

function withComments(comments: unknown[]) {
  const file = cloneJson(minimo) as Record<string, unknown>;
  file.comments = comments;
  return file;
}

const page = () =>
  (minimo as { document: { children: { id: string }[] } }).document.children[0]?.id;

describe('comentarios (1.8)', () => {
  it('lee hilos sueltos y anclados a un nodo, con respuestas', () => {
    const result = parseOblik(
      withComments([
        { id: 'c1', page: page(), position: { x: 10, y: 20 }, messages: [message('m1')] },
        {
          id: 'c2',
          page: page(),
          position: { x: 0, y: 0 },
          node: 'frame0000001',
          offset: { x: 5, y: 5 },
          resolved: true,
          messages: [
            message('m2'),
            { ...message('m3', 'Listo'), editedAt: '2026-12-08T13:00:00Z' },
          ],
        },
      ]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.file.comments?.[1]?.messages).toHaveLength(2);
  });

  it('un hilo necesita un mensaje, y uno anclado a un nodo, su lugar en el nodo', () => {
    expect(
      parseOblik(withComments([{ id: 'c', page: page(), position: { x: 0, y: 0 }, messages: [] }]))
        .ok,
    ).toBe(false);
    expect(
      parseOblik(
        withComments([
          { id: 'c', page: page(), position: { x: 0, y: 0 }, node: 'n', messages: [message('m')] },
        ]),
      ).ok,
    ).toBe(false);
    expect(
      parseOblik(
        withComments([
          {
            id: 'c',
            page: page(),
            position: { x: 0, y: 0 },
            messages: [{ ...message('m'), createdAt: 'ayer' }],
          },
        ]),
      ).ok,
    ).toBe(false);
  });
});

describe('componentes de código (1.9)', () => {
  const withBindings = (codeBindings: unknown) => {
    const file = cloneJson(minimo) as { document: { children: { children?: unknown[] }[] } };
    const page = file.document.children[0];
    if (page) {
      page.children = [
        {
          id: 'boton000001',
          type: 'component',
          name: 'Botón',
          size: { width: 100, height: 40 },
          codeBindings,
        },
      ];
    }
    return parseOblik(file);
  };

  it('acepta un paquete, un export y el nombre de cada prop', () => {
    expect(
      withBindings({ package: '@acme/ui', export: 'Button', props: { Estilo: 'variant' } }).ok,
    ).toBe(true);
  });

  it('el export y las props tienen que ser identificadores de JavaScript', () => {
    expect(withBindings({ package: '@acme/ui', export: 'mi botón' }).ok).toBe(false);
    expect(withBindings({ package: '', export: 'Button' }).ok).toBe(false);
    expect(withBindings({ package: 'x', export: 'Button', props: { a: '1b' } }).ok).toBe(false);
  });
});
