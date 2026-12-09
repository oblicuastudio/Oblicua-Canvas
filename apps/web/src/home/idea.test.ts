import { describe, expect, it } from 'vitest';
import { IDEA_SIZES, readIdea } from './idea';

describe('ideas del Inicio', () => {
  it('elige el tamaño por las palabras de la idea', () => {
    expect(readIdea('una app de delivery').size).toBe(IDEA_SIZES.phone);
    expect(readIdea('Landing para mi tienda').size).toBe(IDEA_SIZES.desktop);
    expect(readIdea('presentación del plan 2027').size).toBe(IDEA_SIZES.slides);
    expect(readIdea('un post para Instagram').size).toBe(IDEA_SIZES.post);
    expect(readIdea('historia de Instagram').size).toBe(IDEA_SIZES.story);
    expect(readIdea('miniatura de YouTube').size).toBe(IDEA_SIZES.thumbnail);
    expect(readIdea('mi CV').size).toBe(IDEA_SIZES.paper);
    expect(readIdea('una idea suelta').size).toBeUndefined();
  });

  it('usa la idea como nombre del documento', () => {
    expect(readIdea('  una   app de delivery ').name).toBe('Una app de delivery');
    expect(readIdea('').name).toBe('');
  });
});
