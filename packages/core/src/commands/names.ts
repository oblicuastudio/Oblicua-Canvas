import type { NodeType } from '@oblicua-canvas/format';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import { defineCommand } from '../session/command';

/**
 * Nombrar capas (ADR 0088): qué capas siguen con el nombre que se puso solo, cómo contarle a la
 * IA qué es cada una y cómo cambiarlas todas en un paso.
 */

/** Los textos y las notas ya se reconocen por lo que dicen; los componentes los nombra alguien. */
const SKIPPED: ReadonlySet<NodeType> = new Set<NodeType>([
  'text',
  'sticky',
  'shapeWithText',
  'connector',
  'component',
  'componentSet',
  'instance',
]);

/** Capas con nombre automático dentro de unas capas, en el orden del documento. */
export function unnamedLayers(
  doc: DocumentStore,
  roots: readonly NodeId[],
  isAutomatic: (name: string) => boolean,
): NodeId[] {
  const found = new Set<NodeId>();
  const visit = (id: NodeId) => {
    const node = doc.get(id);
    if (!node || ('locked' in node && node.locked)) return;
    if (node.type !== 'page' && !SKIPPED.has(node.type) && isAutomatic(node.name)) found.add(id);
    // Lo de adentro de una instancia es de su componente.
    if (node.type !== 'instance') for (const child of doc.childrenOf(id)) visit(child);
  };
  for (const root of roots) visit(root);
  return [...found];
}

const TYPE_WORDS: Partial<Record<NodeType, string>> = {
  section: 'section',
  frame: 'frame',
  group: 'group',
  boolean: 'shape',
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  polygon: 'polygon',
  star: 'star',
  line: 'line',
  vector: 'vector',
  text: 'text',
  instance: 'component',
  component: 'component',
};
const MAX_INSIDE = 6;
const MAX_QUOTE = 32;

const quote = (text: string) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return JSON.stringify(clean.length > MAX_QUOTE ? `${clean.slice(0, MAX_QUOTE)}…` : clean);
};

function hasImage(node: { fills?: readonly { type: string; visible: boolean }[] }): boolean {
  return node.fills?.some((paint) => paint.type === 'image' && paint.visible) ?? false;
}

/** Una línea corta que describe la capa: tipo, medidas, dónde está y qué tiene adentro. */
export function describeLayer(
  doc: DocumentStore,
  id: NodeId,
  isAutomatic: (name: string) => boolean,
): string {
  const word = (child: NodeId): string => {
    const node = doc.get(child);
    if (!node) return '';
    if (node.type === 'text') return `text ${quote(node.characters)}`;
    const kind = hasImage(node as never) ? 'image' : (TYPE_WORDS[node.type] ?? node.type);
    return node.name && !isAutomatic(node.name) ? `${kind} ${quote(node.name)}` : kind;
  };
  const node = doc.get(id);
  if (!node) return '';
  const parts = [word(id)];
  if ('size' in node && node.size) {
    parts.push(`${Math.round(node.size.width)}x${Math.round(node.size.height)}`);
  }
  const parent = doc.parentOf(id);
  const container = parent === undefined ? undefined : doc.get(parent);
  if (container?.type === 'page') parts.push('top level');
  else if (parent !== undefined) {
    parts.push(`in ${word(parent)}`);
    // Los textos que tiene al lado suelen decir para qué sirve una forma suelta.
    const beside = doc
      .childrenOf(parent)
      .filter((child) => child !== id && doc.get(child)?.type === 'text')
      .slice(0, 2)
      .map(word);
    if (beside.length > 0) parts.push(`beside ${beside.join(', ')}`);
  }
  // Primero los textos de cualquier nivel (lo que más dice) y después lo que tiene directo.
  const texts = doc.descendants(id).filter((child) => doc.get(child)?.type === 'text');
  const others = doc.childrenOf(id).filter((child) => doc.get(child)?.type !== 'text');
  const inside = [...texts.slice(0, 4), ...others].slice(0, MAX_INSIDE).map(word);
  if (inside.length > 0) parts.push(`contains ${inside.join(', ')}`);
  return parts.join('; ');
}

export interface RenameLayersArgs {
  readonly names: readonly {
    readonly id: NodeId;
    /** Cómo se llamaba al pedir el cambio: si alguien la renombró mientras tanto, no se toca. */
    readonly before: string;
    readonly after: string;
  }[];
}

/** Cambia varios nombres en un solo paso del historial. Devuelve cuántos cambió. */
export const renameLayers = defineCommand<RenameLayersArgs, number>({
  id: 'nodes.rename',
  run(ctx, args) {
    let count = 0;
    for (const { id, before, after } of args.names) {
      const node = ctx.doc.get(id);
      const name = after.replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!node || node.name !== before || name === '' || name === before) continue;
      ctx.tx.set(id, 'name', name);
      count++;
    }
    return count;
  },
});
