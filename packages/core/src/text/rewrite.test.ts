import { describe, expect, it } from 'vitest';
import { createNode, updateNodes } from '../commands/nodes';
import { createSticky } from '../commands/stickies';
import { setTextRangeStyle } from '../commands/text';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { editableTexts, rewriteTexts, wordChanges } from './rewrite';

const text = (session: Session, characters: string) =>
  session.execute(createNode, {
    type: 'text',
    props: { characters, size: { width: 1, height: 1 } } as never,
  });

/** Aplica los cambios a mano, para comprobar que llevan de un texto al otro. */
const apply = (before: string, after: string) =>
  wordChanges(before, after)
    .reverse()
    .reduce((value, c) => value.slice(0, c.start) + c.text + value.slice(c.end), before);

describe('reescribir textos', () => {
  it('los cambios van por palabras y siempre llegan al texto nuevo', () => {
    expect(wordChanges('Envios a todo el pais', 'Envíos a todo el país')).toEqual([
      { start: 0, end: 6, text: 'Envíos' },
      { start: 17, end: 21, text: 'país' },
    ]);
    expect(wordChanges('igual', 'igual')).toEqual([]);
    for (const [before, after] of [
      ['uno dos tres', 'tres dos uno y más'],
      ['', 'hola'],
      ['hola 👋 mundo', '👋 hola, mundo'],
      ['a\nb\nc', 'a\nc'],
    ] as const) {
      expect(apply(before, after)).toBe(after);
    }
  });

  it('conserva la negrita de lo que no cambió, en un solo paso', () => {
    const session = Session.create({ idGenerator: sequentialIds('r') });
    const first = text(session, 'Envios gratis a todo el pais');
    const second = text(session, 'Iniciar sesion');
    session.execute(updateNodes, { ids: [second], props: { name: 'Iniciar sesion' } });
    session.execute(setTextRangeStyle, {
      id: first,
      start: 7,
      end: 13,
      patch: { fontWeight: 700 },
    });
    const count = session.execute(rewriteTexts, {
      texts: [
        {
          id: first,
          before: 'Envios gratis a todo el pais',
          after: '¡Envíos rápidos y gratis a todo el país!',
        },
        { id: second, before: 'Iniciar sesion', after: 'Iniciar sesión' },
      ],
    });
    expect(count).toBe(2);
    const node = session.doc.get(first);
    if (node?.type !== 'text') throw new Error('texto');
    expect(node.characters).toBe('¡Envíos rápidos y gratis a todo el país!');
    const [run] = node.styleRuns;
    expect(run && node.characters.slice(run.start, run.end)).toBe('gratis');
    expect(session.doc.get(second)).toMatchObject({ name: 'Iniciar sesión' });
    session.undo();
    expect(session.doc.get(first)).toMatchObject({ characters: 'Envios gratis a todo el pais' });
    expect(session.doc.get(second)).toMatchObject({ characters: 'Iniciar sesion' });
  });

  it('no pisa un texto que cambió mientras tanto', () => {
    const session = Session.create({ idGenerator: sequentialIds('r') });
    const id = text(session, 'Nuevo');
    expect(session.execute(rewriteTexts, { texts: [{ id, before: 'Viejo', after: 'Otro' }] })).toBe(
      0,
    );
    expect(session.doc.get(id)).toMatchObject({ characters: 'Nuevo' });
  });

  it('junta los textos con contenido, sin los bloqueados ni el autor de una nota', () => {
    const session = Session.create({ idGenerator: sequentialIds('r') });
    const free = text(session, 'Hola');
    text(session, '  ');
    const locked = text(session, 'Fijo');
    session.execute(updateNodes, { ids: [locked], props: { locked: true } });
    session.execute(createSticky, { x: 0, y: 0, text: 'Una idea', author: 'Lucía' } as never);
    const found = editableTexts(session.doc, [session.currentPage, free]).map((id) => {
      const node = session.doc.get(id);
      return node?.type === 'text' ? node.characters : '';
    });
    expect([...found].sort()).toEqual(['Hola', 'Una idea']);
  });
});
