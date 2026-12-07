import { describe, expect, it } from 'vitest';
import { diffText } from './diff';

describe('diferencia entre dos textos', () => {
  it('escribir, borrar, reemplazar y pegar', () => {
    expect(diffText('Hola', 'Hola!')).toEqual({ start: 4, end: 4, text: '!' });
    expect(diffText('Hola', 'Hla')).toEqual({ start: 1, end: 2, text: '' });
    expect(diffText('Hola mundo', 'Hola gente')).toEqual({ start: 5, end: 10, text: 'gente' });
    expect(diffText('ab', 'a xyz b')).toEqual({ start: 1, end: 1, text: ' xyz ' });
    expect(diffText('igual', 'igual')).toBeUndefined();
  });

  it('con letras repetidas, el cursor dice dónde fue el cambio', () => {
    // "aa" → "aaa" escribiendo al principio (cursor en 1).
    expect(diffText('aa', 'aaa', 1)).toEqual({ start: 0, end: 0, text: 'a' });
    expect(diffText('aa', 'aaa', 3)).toEqual({ start: 2, end: 2, text: 'a' });
    // Borrar la primera de tres (cursor en 0).
    expect(diffText('aaa', 'aa', 0)).toEqual({ start: 0, end: 1, text: '' });
  });

  it('no parte los emoji por la mitad', () => {
    const change = diffText('a😀b', 'a😃b');
    expect(change).toEqual({ start: 1, end: 3, text: '😃' });
  });
});
