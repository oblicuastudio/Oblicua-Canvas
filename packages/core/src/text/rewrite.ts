import type { NodePropsOf } from '@oblicua-canvas/format';
import { stickyParts } from '../commands/stickies';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import { defineCommand } from '../session/command';
import { overrideAt, spliceText } from './runs';

/**
 * Reescribir textos enteros (ADR 0082): lo usa la IA para corregir, acortar o traducir. Cada
 * cambio se aplica palabra por palabra, así lo que no cambió conserva su negrita, su color o su
 * vínculo.
 */

/** Textos que se pueden reescribir dentro de unas capas, en el orden del documento. */
export function editableTexts(doc: DocumentStore, roots: readonly NodeId[]): NodeId[] {
  const found = new Set<NodeId>();
  /** El autor de una nota es un nombre: no se toca. */
  const authors = new Set<NodeId>();
  for (const root of roots) {
    if (!doc.has(root)) continue;
    for (const id of [root, ...doc.descendants(root)]) {
      const node = doc.get(id);
      if (node?.type === 'sticky') {
        const author = stickyParts(doc, id)?.author;
        if (author) authors.add(author);
      }
      if (node?.type === 'text' && !node.locked && node.characters.trim() !== '') found.add(id);
    }
  }
  return [...found].filter((id) => !authors.has(id));
}

interface Change {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** Con textos más largos, comparar palabra por palabra tarda de más. */
const MAX_WORDS = 1500;

/** Los tramos que cambian entre dos textos, palabra por palabra, de adelante hacia atrás. */
export function wordChanges(before: string, after: string): Change[] {
  const words = (text: string) => text.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];
  const a = words(before);
  const b = words(after);
  if (a.length > MAX_WORDS || b.length > MAX_WORDS) {
    return before === after ? [] : [{ start: 0, end: before.length, text: after }];
  }
  // La subsecuencia común más larga, desde el final.
  const width = b.length + 1;
  const common = new Uint16Array((a.length + 1) * width);
  const at = (i: number, j: number) => common[i * width + j] as number;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] =
        a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const changes: Change[] = [];
  let [i, j, offset] = [0, 0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      offset += (a[i] as string).length;
      i++;
      j++;
      continue;
    }
    const start = offset;
    let text = '';
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) {
      if (j >= b.length || (i < a.length && at(i + 1, j) >= at(i, j + 1))) {
        offset += (a[i] as string).length;
        i++;
      } else {
        text += b[j];
        j++;
      }
    }
    changes.push({ start, end: offset, text });
  }
  return changes;
}

export interface RewriteTextsArgs {
  readonly texts: readonly {
    readonly id: NodeId;
    /** Cómo era cuando se pidió el cambio: si alguien lo editó mientras tanto, no se toca. */
    readonly before: string;
    readonly after: string;
  }[];
}

/** Cambia varios textos en un solo paso del historial. Devuelve cuántos cambió. */
export const rewriteTexts = defineCommand<RewriteTextsArgs, number>({
  id: 'text.rewrite',
  run(ctx, args) {
    let count = 0;
    for (const { id, before, after } of args.texts) {
      const node = ctx.doc.get(id) as NodePropsOf<'text'> | undefined;
      if (node?.type !== 'text' || node.characters !== before || before === after) continue;
      if (node.styleRuns.length === 0) {
        ctx.tx.set(id, 'characters', after);
      } else {
        let text = { ...node };
        // De atrás hacia adelante, así los rangos de los que faltan no se corren.
        for (const change of wordChanges(before, after).reverse()) {
          const style =
            change.end > change.start ? overrideAt(text.styleRuns, change.start) : undefined;
          const next = spliceText(text, change.start, change.end, change.text, style);
          text = { ...text, ...next };
        }
        ctx.tx.set(id, 'characters', text.characters);
        ctx.tx.set(id, 'styleRuns', text.styleRuns);
      }
      // Una capa que se llama como su texto lo sigue.
      if (node.name === before) ctx.tx.set(id, 'name', after);
      count++;
    }
    return count;
  },
});
