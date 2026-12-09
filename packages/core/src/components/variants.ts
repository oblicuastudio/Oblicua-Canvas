import type { ComponentPropertyDefinition } from '@oblicua-canvas/format';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';

/**
 * Variantes (H14, ADR 0031), como en Figma: un conjunto (`componentSet`) agrupa componentes
 * cuyo nombre dice sus valores, "Tamaño=Grande, Estado=Activo". Las propiedades de variante
 * salen de esos nombres; no se guardan aparte.
 */

/** Valores de una variante a partir de su nombre ("A=x, B=y"). Lo que no tiene "=" se ignora. */
export function parseVariantName(name: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of name.split(',')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) result[key] = value;
  }
  return result;
}

/** Nombre de una variante a partir de sus valores, en el orden dado. */
export function formatVariantName(values: Readonly<Record<string, string>>): string {
  return Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
}

/** El conjunto de variantes de un componente, si es una variante. */
export function variantSetOf(doc: DocumentStore, componentId: NodeId): NodeId | undefined {
  const parent = doc.parentOf(componentId);
  return parent !== undefined && doc.get(parent)?.type === 'componentSet' ? parent : undefined;
}

/** Propiedades de variante de un conjunto, con sus valores en el orden en que aparecen. */
export function variantProperties(doc: DocumentStore, setId: NodeId): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const child of doc.childrenOf(setId)) {
    const node = doc.get(child);
    if (node?.type !== 'component') continue;
    for (const [key, value] of Object.entries(parseVariantName(node.name))) {
      const values = result.get(key) ?? [];
      if (!values.includes(value)) values.push(value);
      result.set(key, values);
    }
  }
  return result;
}

/**
 * La variante del conjunto que mejor coincide con los valores pedidos: todas si se puede; si
 * no, la que comparte más (como Figma cuando una combinación no existe).
 */
export function findVariant(
  doc: DocumentStore,
  setId: NodeId,
  wanted: Readonly<Record<string, string>>,
): NodeId | undefined {
  let best: NodeId | undefined;
  let bestScore = -1;
  for (const child of doc.childrenOf(setId)) {
    const node = doc.get(child);
    if (node?.type !== 'component') continue;
    const values = parseVariantName(node.name);
    let score = 0;
    for (const [key, value] of Object.entries(wanted)) if (values[key] === value) score++;
    if (score > bestScore) {
      best = child;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Propiedades (booleanas, de texto y de intercambio) de un componente: las suyas o, si es una
 * variante, las de su conjunto.
 */
export function propertyDefinitionsOf(
  doc: DocumentStore,
  componentId: NodeId,
): Readonly<Record<string, ComponentPropertyDefinition>> {
  const set = variantSetOf(doc, componentId);
  const owner = doc.get(set ?? componentId);
  if (owner?.type === 'component' || owner?.type === 'componentSet') {
    return owner.propertyDefinitions;
  }
  return {};
}

/** El componente (o conjunto) que guarda las propiedades de un componente. */
export function propertyOwnerOf(doc: DocumentStore, componentId: NodeId): NodeId {
  return variantSetOf(doc, componentId) ?? componentId;
}
