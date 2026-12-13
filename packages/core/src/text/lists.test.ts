import type { NodePropsOf } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { createNode } from '../commands/nodes';
import { replaceText, setParagraphList } from '../commands/text';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { paragraphLists, paragraphRanges } from './lists';

function setup(characters: string) {
  const session = Session.create({ idGenerator: sequentialIds('n') });
  const id = session.execute(createNode, {
    type: 'text',
    props: { characters, size: { width: 200, height: 20 } },
  });
  const text = () => session.doc.require(id) as NodePropsOf<'text'>;
  return { session, id, text };
}

const kinds = (text: NodePropsOf<'text'>) =>
  paragraphLists(text).map((paragraph) => `${paragraph.list}:${paragraph.indent}`);

describe('listas en el texto', () => {
  it('los párrafos van de salto a salto, con el vacío del final', () => {
    expect(paragraphRanges('a\nbc\n')).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 4 },
      { start: 5, end: 5 },
    ]);
  });

  it('poner una lista en el párrafo del cursor y en los seleccionados', () => {
    const { session, id, text } = setup('Leche\nPan\nHuevos');
    session.execute(setParagraphList, { id, start: 7, end: 7, list: 'bullet' });
    expect(kinds(text())).toEqual(['none:0', 'bullet:0', 'none:0']);
    session.execute(setParagraphList, { id, start: 0, end: 16, list: 'ordered' });
    expect(kinds(text())).toEqual(['ordered:0', 'ordered:0', 'ordered:0']);
    session.undo();
    expect(kinds(text())).toEqual(['none:0', 'bullet:0', 'none:0']);
  });

  it('Enter en un ítem deja otro ítem, también al final', () => {
    const { session, id, text } = setup('Leche');
    session.execute(setParagraphList, { id, start: 0, end: 0, list: 'bullet' });
    session.execute(replaceText, { id, start: 5, end: 5, text: '\n' });
    expect(kinds(text())).toEqual(['bullet:0', 'bullet:0']);
    session.execute(replaceText, { id, start: 6, end: 6, text: 'Pan' });
    expect(kinds(text())).toEqual(['bullet:0', 'bullet:0']);
  });

  it('la sangría sube y baja entre 0 y 5', () => {
    const { session, id, text } = setup('Uno\nDos');
    session.execute(setParagraphList, { id, start: 0, end: 7, list: 'bullet' });
    session.execute(setParagraphList, { id, start: 5, end: 5, indentBy: 1 });
    expect(kinds(text())).toEqual(['bullet:0', 'bullet:1']);
    for (let i = 0; i < 8; i++)
      session.execute(setParagraphList, { id, start: 5, end: 5, indentBy: 1 });
    expect(kinds(text())).toEqual(['bullet:0', 'bullet:5']);
    session.execute(setParagraphList, { id, start: 0, end: 0, indentBy: -1 });
    expect(kinds(text())).toEqual(['bullet:0', 'bullet:5']);
  });
});
