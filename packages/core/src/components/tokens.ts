import {
  type Color,
  cloneJson,
  type DocumentNode,
  type NodeProps,
  type Style,
  type Variable,
  type VariableCollection,
  type VariableValue,
} from '@oblicua-canvas/format';
import type { NodeId, Patch } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { Transaction } from '../model/transaction';

/**
 * Variables y estilos (H15, ADR 0032), como en Figma. Igual que las instancias, lo que una
 * variable o un estilo controla se guarda resuelto en cada nodo: el render, la exportación y
 * cualquier lector del formato ven valores comunes. El núcleo los mantiene al día:
 *
 * - `boundVariables` vincula una propiedad del nodo a una variable ("fills/0" es el color de
 *   la primera pintura; "opacity", "cornerRadius", "strokeWeight", "width", "height",
 *   "characters", "visible").
 * - `variableModes` (en un marco, una página…) elige el modo de cada colección para todo lo que
 *   tiene adentro; sin él, el de por defecto.
 * - `styleIds` aplica estilos locales: `fill`, `stroke`, `effect` y `text`.
 * - Cambiar a mano lo que controla una variable o un estilo lo desvincula (como Figma).
 */

type Root = Omit<DocumentNode, 'children'>;
type Bindings = Readonly<Record<string, string>>;
type StyleIds = Readonly<{ fill?: string; stroke?: string; effect?: string; text?: string }>;

function root(doc: DocumentStore): Root {
  return doc.require(doc.rootId) as Root;
}

export function collectionsOf(doc: DocumentStore): readonly VariableCollection[] {
  return root(doc).variableCollections;
}

export function variablesOf(doc: DocumentStore): readonly Variable[] {
  return root(doc).variables;
}

export function stylesOf(doc: DocumentStore): readonly Style[] {
  return root(doc).styles;
}

/** Modos elegidos para un nodo: los de sus contenedores, el más cercano primero. */
export function modesAt(doc: DocumentStore, id: NodeId): Record<string, string> {
  const result: Record<string, string> = {};
  for (
    let current: NodeId | undefined = id;
    current !== undefined;
    current = doc.parentOf(current)
  ) {
    const node = doc.get(current) as { variableModes?: Record<string, string> } | undefined;
    for (const [collection, mode] of Object.entries(node?.variableModes ?? {})) {
      if (!(collection in result)) result[collection] = mode;
    }
  }
  return result;
}

/** Valor de una variable con esos modos, siguiendo alias (hasta 16 saltos). */
export function resolveVariable(
  doc: DocumentStore,
  variableId: string,
  modes: Readonly<Record<string, string>>,
): Exclude<VariableValue, { alias: string }> | undefined {
  const variables = variablesOf(doc);
  const collections = collectionsOf(doc);
  let id = variableId;
  for (let hop = 0; hop < 16; hop++) {
    const variable = variables.find((item) => item.id === id);
    if (!variable) return undefined;
    const collection = collections.find((item) => item.id === variable.collectionId);
    const mode = modes[variable.collectionId] ?? collection?.defaultModeId;
    const value =
      (mode !== undefined ? variable.valuesByMode[mode] : undefined) ??
      (collection ? variable.valuesByMode[collection.defaultModeId] : undefined);
    if (value === undefined) return undefined;
    if (typeof value === 'object' && 'alias' in value) {
      id = value.alias;
      continue;
    }
    return value;
  }
  return undefined;
}

/** El valor que una propiedad vinculada tiene hoy en el nodo (para comparar). */
function currentValue(node: Record<string, unknown>, key: string): unknown {
  const [base, index] = key.split('/');
  if ((base === 'fills' || base === 'strokes') && index !== undefined) {
    const paint = (node[base] as { type?: string; color?: unknown }[] | undefined)?.[Number(index)];
    return paint?.type === 'solid' ? paint.color : undefined;
  }
  if (key === 'width' || key === 'height') {
    return (node.size as Record<string, number> | undefined)?.[key];
  }
  return node[key];
}

/** Escribe en el nodo el valor de una variable vinculada, si el tipo encaja y cambió. */
function writeValue(tx: Transaction, id: NodeId, key: string, value: unknown): void {
  const node = tx.doc.require(id) as Record<string, unknown>;
  if (JSON.stringify(currentValue(node, key)) === JSON.stringify(value)) return;
  const [base, index] = key.split('/');
  if ((base === 'fills' || base === 'strokes') && index !== undefined) {
    if (!isColor(value)) return;
    const paints = [...((node[base] as Record<string, unknown>[] | undefined) ?? [])];
    const paint = paints[Number(index)];
    if (paint?.type !== 'solid') return;
    paints[Number(index)] = { ...paint, color: { ...value } };
    tx.set(id, base, paints);
    return;
  }
  if (key === 'width' || key === 'height') {
    const size = node.size as { width: number; height: number } | undefined;
    if (!size || typeof value !== 'number' || value < 0) return;
    tx.set(id, 'size', { ...size, [key]: value });
    return;
  }
  if (!(key in node)) return;
  const expected = typeof node[key];
  if (typeof value !== expected) return;
  tx.set(id, key, value);
}

function isColor(value: unknown): value is Color {
  return typeof value === 'object' && value !== null && 'r' in value && 'g' in value;
}

/** Aplica estilos y variables a un nodo (en ese orden: la variable gana sobre el estilo). */
export function applyTokens(tx: Transaction, id: NodeId): void {
  const doc = tx.doc;
  const node = doc.get(id) as
    | (NodeProps & { styleIds?: StyleIds; boundVariables?: Bindings })
    | undefined;
  if (!node) return;
  const styles = stylesOf(doc);
  const ids = node.styleIds ?? {};
  const record = node as unknown as Record<string, unknown>;
  const set = (key: string, value: unknown) => {
    if (key in record && JSON.stringify(record[key]) !== JSON.stringify(value)) {
      tx.set(id, key, cloneJson(value));
    }
  };
  for (const [kind, styleId] of Object.entries(ids)) {
    const style = styles.find((item) => item.id === styleId);
    if (!style) continue;
    if (kind === 'fill' && style.type === 'paint') set('fills', style.paints);
    else if (kind === 'stroke' && style.type === 'paint') set('strokes', style.paints);
    else if (kind === 'effect' && style.type === 'effect') set('effects', style.effects);
    else if (kind === 'text' && style.type === 'text' && node.type === 'text') {
      set('style', { ...node.style, ...style.style });
    }
  }
  const bindings = node.boundVariables ?? {};
  if (Object.keys(bindings).length === 0) return;
  const modes = modesAt(doc, id);
  for (const [key, variableId] of Object.entries(bindings)) {
    const value = resolveVariable(doc, variableId, modes);
    if (value !== undefined) writeValue(tx, id, key, value);
  }
}

/** ¿Lo que controla este estilo sigue igual en el nodo? */
function styleMatches(node: Record<string, unknown>, kind: string, style: Style): boolean {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (kind === 'fill' && style.type === 'paint') return same(node.fills, style.paints);
  if (kind === 'stroke' && style.type === 'paint') return same(node.strokes, style.paints);
  if (kind === 'effect' && style.type === 'effect') return same(node.effects, style.effects);
  if (kind === 'text' && style.type === 'text') {
    const current = (node.style ?? {}) as Record<string, unknown>;
    return Object.entries(style.style).every(([key, value]) => same(current[key], value));
  }
  return true;
}

const STYLE_KEYS: Record<string, string> = {
  fills: 'fill',
  strokes: 'stroke',
  effects: 'effect',
  style: 'text',
};

/**
 * Después de cada comando (y de actualizar instancias): desvincula lo que se cambió a mano y
 * vuelve a resolver estilos y variables donde puede haber cambiado algo.
 *
 * `ownEnd` es dónde terminan los parches del comando mismo (los demás son automáticos).
 */
export function applyTokenRules(tx: Transaction, ownEnd: number): void {
  const doc = tx.doc;
  const patches = tx.patches;
  if (patches.length === 0) return;

  // 1. Lo cambiado a mano deja de seguir a su estilo o a su variable.
  for (const patch of patches.slice(0, ownEnd)) {
    if (patch.op !== 'set' || !doc.has(patch.id)) continue;
    const node = doc.require(patch.id) as Record<string, unknown> & {
      styleIds?: StyleIds;
      boundVariables?: Bindings;
    };
    const kind = STYLE_KEYS[patch.key];
    const styleId = kind ? node.styleIds?.[kind as keyof StyleIds] : undefined;
    if (kind && styleId) {
      const style = stylesOf(doc).find((item) => item.id === styleId);
      if (style && !styleMatches(node, kind, style)) {
        const next: Record<string, string> = { ...node.styleIds };
        delete next[kind];
        tx.set(patch.id, 'styleIds', next);
      }
    }
    const bindings = node.boundVariables;
    if (bindings) {
      const modes = modesAt(doc, patch.id);
      const next: Record<string, string> = { ...bindings };
      let changed = false;
      for (const [key, variableId] of Object.entries(bindings)) {
        const base = key.split('/')[0];
        const touches =
          base === patch.key || (patch.key === 'size' && (key === 'width' || key === 'height'));
        if (!touches) continue;
        const value = resolveVariable(doc, variableId, modes);
        if (JSON.stringify(currentValue(node, key)) !== JSON.stringify(value)) {
          delete next[key];
          changed = true;
        }
      }
      if (changed) tx.set(patch.id, 'boundVariables', next);
    }
  }

  // 2. Dónde hay que volver a resolver.
  const affected = new Set<NodeId>();
  let everything = false;
  const subtree = (id: NodeId) => {
    if (!doc.has(id)) return;
    affected.add(id);
    for (const child of doc.descendants(id)) affected.add(child);
  };
  for (const patch of patches as readonly Patch[]) {
    switch (patch.op) {
      case 'set':
        if (patch.id === doc.rootId) {
          if (['variables', 'variableCollections', 'styles'].includes(patch.key)) everything = true;
        } else if (patch.key === 'variableModes') subtree(patch.id);
        else if (patch.key === 'boundVariables' || patch.key === 'styleIds') affected.add(patch.id);
        break;
      case 'create':
        affected.add(patch.node.id);
        break;
      case 'move':
        subtree(patch.id);
        break;
      case 'delete':
        break;
    }
  }
  const ids = everything ? [...doc.ids()] : [...affected];
  for (const id of ids) {
    const node = doc.get(id) as { boundVariables?: Bindings; styleIds?: StyleIds } | undefined;
    if (!node) continue;
    const hasBindings = node.boundVariables && Object.keys(node.boundVariables).length > 0;
    const hasStyles = node.styleIds && Object.keys(node.styleIds).length > 0;
    if (hasBindings || hasStyles) applyTokens(tx, id);
  }
}
