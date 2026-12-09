import { describe, expect, it } from 'vitest';
import minimo from '../fixtures/minimo.ocanvas.json';
import { parseOblicua } from './io';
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
    const result = parseOblicua(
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
      parseOblicua(
        withComments([{ id: 'c', page: page(), position: { x: 0, y: 0 }, messages: [] }]),
      ).ok,
    ).toBe(false);
    expect(
      parseOblicua(
        withComments([
          { id: 'c', page: page(), position: { x: 0, y: 0 }, node: 'n', messages: [message('m')] },
        ]),
      ).ok,
    ).toBe(false);
    expect(
      parseOblicua(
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
    return parseOblicua(file);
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

describe('prototipado (1.10)', () => {
  const withInteraction = (interactions: unknown) => {
    const file = cloneJson(minimo) as { document: { children: Record<string, unknown>[] } };
    const page = file.document.children[0] as Record<string, unknown>;
    page.prototypeStart = 'inicio000001';
    page.children = [
      { id: 'inicio000001', type: 'frame', name: 'Inicio', size: { width: 10, height: 10 } },
      {
        id: 'boton0000001',
        type: 'rectangle',
        name: 'Botón',
        size: { width: 10, height: 10 },
        interactions,
      },
    ];
    return parseOblicua(file);
  };

  it('acepta ir a un marco con transición, volver y abrir un enlace', () => {
    const result = withInteraction([
      { action: { type: 'navigate', destination: 'inicio000001', transition: { type: 'push' } } },
      { trigger: 'hover', action: { type: 'back' } },
      {
        trigger: 'after-delay',
        delay: 1000,
        action: { type: 'open-url', url: 'https://oblicua.app' },
      },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const node = result.file.document.children[0]?.children?.[1] as {
        interactions: { trigger: string; action: { transition?: { duration: number } } }[];
      };
      expect(node.interactions[0]?.trigger).toBe('click');
      expect(node.interactions[0]?.action.transition?.duration).toBe(300);
    }
  });

  it('rechaza acciones y enlaces inválidos', () => {
    expect(withInteraction([{ action: { type: 'saltar' } }]).ok).toBe(false);
    expect(withInteraction([{ action: { type: 'open-url', url: 'no es url' } }]).ok).toBe(false);
  });
});
