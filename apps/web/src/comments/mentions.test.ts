import { describe, expect, it } from 'vitest';
import { mentionedIn, mentionQuery } from './mentions';

describe('menciones', () => {
  it('reconoce la palabra con @ que se está escribiendo', () => {
    expect(mentionQuery('Hola @An', 8)).toEqual({ start: 5, query: 'An' });
    expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
    // Un mail no es una mención, ni una palabra ya terminada.
    expect(mentionQuery('ana@mail', 8)).toBeUndefined();
    expect(mentionQuery('@Ana listo', 10)).toBeUndefined();
    // Cuenta hasta el cursor, no hasta el final.
    expect(mentionQuery('Hola @Be y más', 8)).toEqual({ start: 5, query: 'Be' });
  });

  it('encuentra a quién se menciona, también con espacios en el nombre', () => {
    const people = [
      { id: 'a', name: 'Ana García' },
      { id: 'b', name: 'Beto' },
      { id: 'c', name: '' },
    ];
    expect(mentionedIn('@Ana García y @Beto miren', people)).toEqual(['a', 'b']);
    expect(mentionedIn('Ana y Beto, sin arroba', people)).toEqual([]);
  });
});
