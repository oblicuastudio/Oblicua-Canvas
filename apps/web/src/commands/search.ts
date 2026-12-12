/**
 * Búsqueda de las acciones rápidas (ADR 0048). Sin dependencias: ignora mayúsculas y tildes
 * ("alineacion" encuentra "Alineación"), acepta palabras sueltas en cualquier orden y ordena
 * por qué tan bien coincide cada comando.
 */

export interface Searchable {
  label: string;
  /** Sección o categoría ("Capas", "Plugins"); cuenta menos que el nombre. */
  section: string;
  /** Sinónimos y palabras en otros idiomas que ayudan a encontrarlo. */
  keywords?: string | undefined;
}

/** Minúsculas, sin tildes ni diéresis, con los espacios normalizados. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function words(text: string): string[] {
  return text.split(/[\s/·:,.()-]+/).filter(Boolean);
}

/** `true` si las letras de `needle` aparecen en orden dentro de `haystack`. */
/**
 * Las letras de `needle` en orden dentro de `haystack`, y cerca: en un tramo de hasta el doble
 * de su largo (así "rect" encuentra "rectángulo", pero "alinear" no encuentra "página: para
 * revisar").
 */
function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length === 0) return true;
  const limit = needle.length * 2;
  for (let start = 0; start < haystack.length; start++) {
    if (haystack[start] !== needle[0]) continue;
    let i = 0;
    for (let j = start; j < haystack.length && j - start < limit; j++) {
      if (haystack[j] === needle[i]) i++;
      if (i === needle.length) return true;
    }
  }
  return false;
}

/**
 * Puntaje de un comando para la búsqueda, o `undefined` si no coincide. Cada palabra buscada
 * tiene que aparecer: al principio de una palabra del nombre suma más que en el medio, y el
 * nombre cuenta más que la sección o los sinónimos.
 */
export function score(query: string, item: Searchable): number | undefined {
  const q = normalize(query);
  if (q === '') return 0;
  const label = normalize(item.label);
  const labelWords = words(label);
  const extra = normalize(`${item.section} ${item.keywords ?? ''}`);
  const extraWords = words(extra);

  let total = 0;
  for (const token of words(q)) {
    if (labelWords.some((word) => word.startsWith(token))) total += 100;
    else if (label.includes(token)) total += 50;
    else if (extraWords.some((word) => word.startsWith(token))) total += 30;
    else if (extra.includes(token)) total += 15;
    else if (token.length > 2 && isSubsequence(token, label)) total += 5;
    else return undefined;
  }
  if (label.startsWith(q)) total += 200;
  else if (label.includes(q)) total += 60;
  // Entre iguales, el nombre más corto se parece más a lo buscado.
  return total - label.length / 100;
}

/** Filtra y ordena; a igual puntaje se conserva el orden original. */
export function search<T extends Searchable>(query: string, items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index, score: score(query, item) }))
    .filter(
      (entry): entry is { item: T; index: number; score: number } => entry.score !== undefined,
    )
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}
