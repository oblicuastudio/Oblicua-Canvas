import { Session } from '@oblicua-canvas/core';
import { checkInvariants } from '@oblicua-canvas/core/testing';
import { validateReferences } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { deliveryApp } from './delivery';
import { TEMPLATES } from './templates';

describe('plantillas de la comunidad', () => {
  it('cada una arma un archivo válido que abre el núcleo', async () => {
    for (const template of TEMPLATES.filter((t) => t.id !== 'demo')) {
      const file = await template.build();
      expect(validateReferences(file.document), template.id).toEqual([]);
      checkInvariants(Session.fromFile(file).doc);
    }
  });

  it('la app de delivery trae cuatro pantallas con el prototipo armado', () => {
    const file = deliveryApp();
    const page = file.document.children[0];
    const screens = page?.children ?? [];
    expect(screens.map((screen) => screen.name)).toEqual([
      '1 · Inicio',
      '2 · Restaurante',
      '3 · Tu pedido',
      '4 · Seguimiento',
    ]);
    expect(page?.prototypeStart).toBe(screens[0]?.id);
    type Node = { interactions?: { action: unknown }[]; children?: Node[] };
    const actions = (nodes: Node[]): unknown[] =>
      nodes.flatMap((node) => [
        ...(node.interactions ?? []).map((i) => i.action),
        ...actions(node.children ?? []),
      ]);
    const links = actions(screens as Node[]);
    expect(links).toHaveLength(7);
  });
});
