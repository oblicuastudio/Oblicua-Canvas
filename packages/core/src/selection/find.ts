import type { NodePropsOf } from '@oblicua-canvas/format';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import { defineCommand } from '../session/command';
import { overrideAt, spliceText } from '../text/runs';

/**
 * Buscar y reemplazar (H36, ADR 0052), como "Buscar y reemplazar" de Figma: busca en el
 * contenido de los textos y en los nombres de las demás capas; reemplaza solo en los textos.
 */

export interface FindOptions {
  /** Distinguir mayúsculas de minúsculas (por defecto, no). */
  matchCase?: boolean | undefined;
  /** Solo palabras completas (por defecto, no). */
  wholeWord?: boolean | undefined;
}

export interface FindMatch {
  readonly id: NodeId;
  readonly page: NodeId;
  /** `characters`: dentro de un texto (se puede reemplazar); `name`: el nombre de una capa. */
  readonly field: 'characters' | 'name';
  /** Rango en unidades UTF-16. */
  readonly start: number;
  readonly end: number;
}

const WORD = /[\p{L}\p{N}_]/u;

/** Posiciones de `query` en `text`, sin superponerse. */
export function findInString(text: string, query: string, options: FindOptions = {}): number[] {
  if (query === '') return [];
  const haystack = options.matchCase ? text : text.toLocaleLowerCase();
  const needle = options.matchCase ? query : query.toLocaleLowerCase();
  const found: number[] = [];
  let from = 0;
  for (;;) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) break;
    const end = index + needle.length;
    const isWhole =
      !options.wholeWord || (!WORD.test(text.charAt(index - 1)) && !WORD.test(text.charAt(end)));
    if (isWhole) {
      found.push(index);
      from = end;
    } else {
      from = index + 1;
    }
  }
  return found;
}

/**
 * Coincidencias en las páginas pedidas, en orden del documento (de arriba hacia abajo en el
 * panel de capas: padres antes que hijos). Los textos se buscan por contenido; el resto de las
 * capas, por nombre.
 */
export function findText(
  doc: DocumentStore,
  pages: readonly NodeId[],
  query: string,
  options: FindOptions = {},
): FindMatch[] {
  const matches: FindMatch[] = [];
  if (query === '') return matches;
  for (const page of pages) {
    for (const id of doc.descendants(page)) {
      const node = doc.get(id) as { type?: string; name?: string; characters?: string };
      const field = node?.type === 'text' ? 'characters' : 'name';
      const value = (field === 'characters' ? node?.characters : node?.name) ?? '';
      for (const start of findInString(value, query, options)) {
        matches.push({ id, page, field, start, end: start + query.length });
      }
    }
  }
  return matches;
}

export interface ReplaceMatchesArgs {
  /** Coincidencias a reemplazar; las de nombres se ignoran. */
  matches: readonly FindMatch[];
  replacement: string;
}

/**
 * Reemplaza las coincidencias dentro de los textos en un solo paso del historial. Lo nuevo toma
 * el estilo del primer carácter reemplazado, así una palabra en negrita sigue en negrita.
 * Devuelve cuántas reemplazó.
 */
export const replaceMatches = defineCommand<ReplaceMatchesArgs, number>({
  id: 'text.replace-matches',
  run(ctx, args) {
    const byNode = new Map<NodeId, FindMatch[]>();
    for (const match of args.matches) {
      if (match.field !== 'characters') continue;
      const list = byNode.get(match.id) ?? [];
      list.push(match);
      byNode.set(match.id, list);
    }
    let count = 0;
    for (const [id, matches] of byNode) {
      const node = ctx.doc.get(id) as NodePropsOf<'text'> | undefined;
      if (node?.type !== 'text') continue;
      let text = { ...node };
      // De atrás hacia adelante, así los rangos de las que faltan no se corren.
      const sorted = [...matches].sort((a, b) => b.start - a.start);
      let lastStart = Number.POSITIVE_INFINITY;
      for (const match of sorted) {
        if (match.end > lastStart || match.end > text.characters.length) continue;
        const style = overrideAt(text.styleRuns, match.start);
        const next = spliceText(text, match.start, match.end, args.replacement, style);
        text = { ...text, ...next };
        lastStart = match.start;
        count++;
      }
      if (text.characters !== node.characters) {
        ctx.tx.set(id, 'characters', text.characters);
        ctx.tx.set(id, 'styleRuns', text.styleRuns);
      }
    }
    return count;
  },
});
