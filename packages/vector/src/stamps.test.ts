import { Session, STAMP_SIZE, STAMPS, sequentialIds } from '@oblicua-canvas/core';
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
});
