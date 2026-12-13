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

  it('las de pizarra abren en el modo Pizarra, con sus piezas bien unidas (ADR 0067)', async () => {
    const boards = TEMPLATES.filter((template) => template.kind === 'whiteboard');
    expect(boards).toHaveLength(6);
    for (const template of boards) {
      const session = Session.fromFile(await template.build());
      const doc = session.doc;
      const page = doc.require(doc.pages()[0] as string);
      expect(page.type === 'page' && page.mode, template.id).toBe('whiteboard');
      const types = new Set([...doc.ids()].map((id) => doc.typeOf(id)));
      expect(types.has('sticky') || types.has('shapeWithText'), template.id).toBe(true);
      for (const id of doc.ids()) {
        if (doc.typeOf(id) !== 'connector') continue;
        const connector = doc.require(id);
        if (connector.type !== 'connector') continue;
        expect(doc.has(connector.start.node ?? ''), template.id).toBe(true);
        expect(doc.has(connector.end.node ?? ''), template.id).toBe(true);
        expect(connector.points.length, template.id).toBeGreaterThan(1);
      }
      session.dispose();
    }
  });
});
