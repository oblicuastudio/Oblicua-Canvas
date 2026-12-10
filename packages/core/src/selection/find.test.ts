import { describe, expect, it } from 'vitest';
import { createNode, updateNodes } from '../commands/nodes';
import { setTextRangeStyle } from '../commands/text';
import { sequentialIds } from '../ids';
import { Session } from '../session/session';
import { findInString, findText, replaceMatches } from './find';

const text = (s: Session, characters: string) =>
  s.execute(createNode, {
    type: 'text',
    props: { characters, size: { width: 1, height: 1 } } as never,
  });

describe('buscar', () => {
  it('ignora mayúsculas salvo que se pida, y no superpone', () => {
    expect(findInString('Hola hola HOLA', 'hola')).toEqual([0, 5, 10]);
    expect(findInString('Hola hola HOLA', 'hola', { matchCase: true })).toEqual([5]);
    expect(findInString('aaaa', 'aa')).toEqual([0, 2]);
    expect(findInString('algo', '')).toEqual([]);
  });

  it('palabras completas, también con tildes', () => {
    expect(findInString('pan panadería pan', 'pan', { wholeWord: true })).toEqual([0, 14]);
    expect(findInString('café cafés', 'café', { wholeWord: true })).toEqual([0]);
  });

  it('busca en el contenido de los textos y en el nombre de las demás capas', () => {
    const s = Session.create({ idGenerator: sequentialIds('f') });
    const hello = text(s, 'Envío gratis');
    const rect = s.execute(createNode, {
      type: 'rectangle',
      props: { name: 'Botón envío', size: { width: 10, height: 10 } } as never,
    });
    const matches = findText(s.doc, [s.currentPage], 'envío');
    expect(matches).toEqual([
      { id: hello, page: s.currentPage, field: 'characters', start: 0, end: 5 },
      { id: rect, page: s.currentPage, field: 'name', start: 6, end: 11 },
    ]);
  });
});

describe('reemplazar', () => {
  it('reemplaza todo en un paso, solo en textos, conservando el estilo', () => {
    const s = Session.create({ idGenerator: sequentialIds('r') });
    const a = text(s, 'Total: $900 y $900');
    const b = text(s, 'Envío $900');
    const rect = s.execute(createNode, {
      type: 'rectangle',
      props: { name: '$900', size: { width: 10, height: 10 } } as never,
    });
    // El segundo "$900" de `a`, en negrita.
    s.execute(setTextRangeStyle, { id: a, start: 14, end: 18, patch: { fontWeight: 700 } });

    const matches = findText(s.doc, [s.currentPage], '$900');
    expect(matches).toHaveLength(4);
    const count = s.execute(replaceMatches, { matches, replacement: '$1.200' });
    expect(count).toBe(3);
    expect(s.doc.get(a)).toMatchObject({
      characters: 'Total: $1.200 y $1.200',
      styleRuns: [{ start: 16, end: 22, style: { fontWeight: 700 } }],
    });
    expect(s.doc.get(b)).toMatchObject({ characters: 'Envío $1.200' });
    // Los nombres no se tocan.
    expect(s.doc.get(rect)).toMatchObject({ name: '$900' });

    s.undo();
    expect(s.doc.get(a)).toMatchObject({ characters: 'Total: $900 y $900' });
    expect(s.doc.get(b)).toMatchObject({ characters: 'Envío $900' });
  });

  it('salta coincidencias viejas que ya no están en el texto', () => {
    const s = Session.create({ idGenerator: sequentialIds('v') });
    const a = text(s, 'uno dos');
    const matches = findText(s.doc, [s.currentPage], 'dos');
    s.execute(updateNodes, { ids: [a], props: { characters: 'uno' } });
    expect(s.execute(replaceMatches, { matches, replacement: 'tres' })).toBe(0);
    expect(s.doc.get(a)).toMatchObject({ characters: 'uno' });
  });
});
