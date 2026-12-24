import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import type { NodeId } from '../model/patch';
import { Session } from '../session/session';
import { describeLayer, renameLayers, unnamedLayers } from './names';
import { createNode } from './nodes';

const automatic = (name: string) => name === '' || /^(Marco|Rectángulo) \d+$/.test(name);

const size = { width: 10, height: 10 };

function setup() {
  const session = Session.create({ idGenerator: sequentialIds('n') });
  const add = (type: string, props: object, parent?: NodeId) =>
    session.execute(createNode, { type, props, ...(parent ? { parent } : {}) } as never) as NodeId;
  const card = add('frame', { name: 'Marco 1', size: { width: 300.4, height: 120 } });
  const button = add('frame', { name: 'Marco 2', size: { width: 90, height: 32 } }, card);
  add('text', { characters: 'Comprar\nahora', size }, button);
  const mine = add('rectangle', { name: 'Foto de portada', size }, card);
  const locked = add('rectangle', { name: 'Rectángulo 9', locked: true, size }, card);
  return { session, card, button, mine, locked };
}

describe('nombrar capas', () => {
  it('solo toma las que tienen nombre automático', () => {
    const { session, card, button } = setup();
    expect(unnamedLayers(session.doc, [session.currentPage], automatic)).toEqual([card, button]);
    expect(unnamedLayers(session.doc, [button, card], automatic)).toEqual([button, card]);
  });

  it('describe qué es, dónde está y qué dice', () => {
    const { session, card, button } = setup();
    expect(describeLayer(session.doc, card, automatic)).toBe(
      'frame; 300x120; top level; contains text "Comprar ahora", frame, rectangle "Foto de portada", rectangle',
    );
    expect(describeLayer(session.doc, button, automatic)).toBe(
      'frame; 90x32; in frame; contains text "Comprar ahora"',
    );
  });

  it('renombra en un paso y no pisa lo que alguien cambió mientras tanto', () => {
    const { session, card, button, mine } = setup();
    const count = session.execute(renameLayers, {
      names: [
        { id: card, before: 'Marco 1', after: '  Tarjeta de\nproducto ' },
        { id: button, before: 'Marco 2', after: 'Botón comprar' },
        { id: mine, before: 'Rectángulo 1', after: 'Otro' },
      ],
    });
    expect(count).toBe(2);
    expect([card, button, mine].map((id) => session.doc.get(id)?.name)).toEqual([
      'Tarjeta de producto',
      'Botón comprar',
      'Foto de portada',
    ]);
    session.undo();
    expect(session.doc.get(card)?.name).toBe('Marco 1');
    expect(session.doc.get(button)?.name).toBe('Marco 2');
  });
});
