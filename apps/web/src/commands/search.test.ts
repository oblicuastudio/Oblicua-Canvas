import { describe, expect, it } from 'vitest';
import { normalize, score, search } from './search';

const items = [
  { label: 'Alinear a la izquierda', section: 'Alinear' },
  { label: 'Agrupar la selección', section: 'Capas', keywords: 'group' },
  { label: 'Desagrupar', section: 'Capas', keywords: 'ungroup' },
  { label: 'Crear componente', section: 'Capas', keywords: 'component' },
  { label: 'Ir a la página Pantallas', section: 'Páginas' },
  { label: 'Grilla de rectángulos', section: 'Plugins' },
];

const labels = (query: string) => search(query, items).map((item) => item.label);

describe('búsqueda de acciones rápidas', () => {
  it('ignora mayúsculas y tildes', () => {
    expect(normalize('  Páginas  Ñandú ')).toBe('paginas nandu');
    expect(labels('PAGINA')).toEqual(['Ir a la página Pantallas']);
  });

  it('acepta palabras sueltas en cualquier orden', () => {
    expect(labels('izq alin')).toEqual(['Alinear a la izquierda']);
  });

  it('pone primero lo que empieza igual', () => {
    expect(labels('agrup')).toEqual(['Agrupar la selección', 'Desagrupar']);
  });

  it('encuentra por sinónimos y por sección', () => {
    expect(labels('component')).toEqual(['Crear componente']);
    expect(labels('ungroup')).toEqual(['Desagrupar']);
    expect(labels('plugins')).toEqual(['Grilla de rectángulos']);
  });

  it('exige que aparezcan todas las palabras', () => {
    expect(labels('agrupar zzz')).toEqual([]);
    expect(score('xyz', items[0] as (typeof items)[number])).toBeUndefined();
  });

  it('sin texto devuelve todo en el orden original', () => {
    expect(labels('')).toEqual(items.map((item) => item.label));
  });
});
