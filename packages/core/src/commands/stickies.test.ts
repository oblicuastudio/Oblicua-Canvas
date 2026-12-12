import type { NodePropsOf } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import type { TextMeasurer } from '../session/text';
import { createSticky, STICKY_COLORS, STICKY_SIZE, setStickyColor, stickyParts } from './stickies';
import { replaceText } from './text';

/** 10 px por carácter y 26 px por línea, cortando al ancho en "alto automático". */
const measurer: TextMeasurer = {
  measure(node) {
    const perLine = Math.max(1, Math.floor(node.size.width / 10));
    const lines = node.characters
      .split('\n')
      .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
    if (node.autoResize === 'height') return { width: node.size.width, height: lines * 26 };
    return {
      width: Math.max(...node.characters.split('\n').map((l) => l.length)) * 10,
      height: 16,
    };
  },
};

function setup() {
  const session = Session.create({ idGenerator: sequentialIds('n'), textMeasurer: measurer });
  const id = session.execute(createSticky, { x: 100, y: 50, author: 'Lucía' });
  const parts = stickyParts(session.doc, id);
  if (!parts) throw new Error('Sin partes');
  return { session, id, parts };
}

const sticky = (session: Session, id: string) => session.doc.require(id) as NodePropsOf<'sticky'>;

describe('notas adhesivas', () => {
  it('se crean cuadradas, amarillas, con su texto y el autor abajo', () => {
    const { session, id, parts } = setup();
    expect(sticky(session, id)).toMatchObject({
      color: 'yellow',
      author: 'Lucía',
      size: { width: STICKY_SIZE, height: STICKY_SIZE },
    });
    expect(session.selection).toEqual([id]);
    const author = session.doc.require(parts.author as string) as NodePropsOf<'text'>;
    expect(author.characters).toBe('Lucía');
    expect(author.locked).toBe(true);
    expect(author.transform[5] + author.size.height).toBe(STICKY_SIZE - 20);
  });

  it('crecen con lo escrito y vuelven a ser cuadradas', () => {
    const { session, id, parts } = setup();
    const long = 'una idea bastante larga '.repeat(12);
    session.execute(replaceText, { id: parts.content, start: 0, end: 0, text: long });
    expect(sticky(session, id).size.height).toBeGreaterThan(STICKY_SIZE);
    session.execute(replaceText, { id: parts.content, start: 0, end: long.length, text: 'Corta' });
    expect(sticky(session, id).size.height).toBe(STICKY_SIZE);
  });

  it('cambian de color en un paso', () => {
    const { session, id } = setup();
    session.execute(setStickyColor, { ids: [id], color: 'pink' });
    expect(sticky(session, id).color).toBe('pink');
    expect(sticky(session, id).fills[0]).toMatchObject({ color: STICKY_COLORS.pink });
    session.undo();
    expect(sticky(session, id).color).toBe('yellow');
  });
});
