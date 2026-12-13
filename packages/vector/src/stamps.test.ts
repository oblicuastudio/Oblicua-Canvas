import {
  createSticky,
  deleteNodes,
  Session,
  STAMP_SIZE,
  STAMPS,
  sequentialIds,
  translateNodes,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { createStamp, stampIconNetwork } from './stamps';

describe('sellos', () => {
  it('se ponen centrados en el punto: un círculo de color y el ícono, con quien los puso', () => {
    const session = Session.create({ idGenerator: sequentialIds('n') });
    const id = session.execute(createStamp, { x: 100, y: 80, stamp: 'party', author: 'Lucía' });
    const group = session.doc.require(id) as NodePropsOf<'group'>;
    expect(group.transform[4]).toBe(100 - STAMP_SIZE / 2);
    expect(group.pluginData['oblicua.pizarra']).toEqual({ sello: 'party', autor: 'Lucía' });
    const [circle, icon] = session.doc.childrenOf(id);
    expect(session.doc.typeOf(circle as string)).toBe('ellipse');
    const vector = session.doc.require(icon as string) as NodePropsOf<'vector'>;
    expect(vector.fills).toEqual([]);
    expect(vector.network.segments.length).toBeGreaterThan(5);
    session.undo();
    expect(session.doc.has(id)).toBe(false);
  });

  it('cada ícono se lee de sus trazados', () => {
    for (const stamp of STAMPS) {
      expect(stampIconNetwork(stamp).segments.length).toBeGreaterThan(0);
    }
  });

  it('pegado a una nota, la sigue al moverla y se despega si se aleja o se borra (ADR 0070)', () => {
    const session = Session.create({ idGenerator: sequentialIds('n') });
    const note = session.execute(createSticky, { x: 0, y: 0, text: 'Idea' });
    const stamp = session.execute(createStamp, { x: 230, y: 10, stamp: 'like', on: note });
    const at = () => session.doc.worldBounds(stamp);
    const before = at();
    session.execute(translateNodes, { ids: [note], dx: 100, dy: 50 });
    expect(at()?.x).toBe((before?.x ?? 0) + 100);
    expect(at()?.y).toBe((before?.y ?? 0) + 50);
    // Movido lejos a mano, se despega: la nota ya no lo lleva.
    session.execute(translateNodes, { ids: [stamp], dx: 900, dy: 0 });
    const away = at();
    session.execute(translateNodes, { ids: [note], dx: 10, dy: 0 });
    expect(at()).toEqual(away);
    // Pegado otra vez, borrar la nota lo deja donde estaba.
    const again = session.execute(createStamp, { x: 340, y: 60, stamp: 'heart', on: note });
    const where = session.doc.worldBounds(again);
    session.execute(deleteNodes, { ids: [note] });
    expect(session.doc.worldBounds(again)).toEqual(where);
    const group = session.doc.require(again) as NodePropsOf<'group'>;
    expect(group.pluginData['oblicua.pizarra']?.sobre).toBeUndefined();
  });
});
