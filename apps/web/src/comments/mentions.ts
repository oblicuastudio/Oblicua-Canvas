import type { Person } from '../account/notices';

/** Menciones con @ en los comentarios (ADR 0086). */

/** La palabra con @ que se está escribiendo, justo antes del cursor. */
export function mentionQuery(
  text: string,
  caret: number,
): { start: number; query: string } | undefined {
  const match = /(^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, caret));
  if (!match) return undefined;
  return { start: caret - (match[2]?.length ?? 0) - 1, query: match[2] ?? '' };
}

/** Las personas mencionadas en el texto (`@Nombre`). */
export function mentionedIn(body: string, people: readonly Person[]): string[] {
  return people
    .filter((person) => person.name && body.includes(`@${person.name}`))
    .map((person) => person.id);
}
