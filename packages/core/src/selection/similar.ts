import { jsonEqual } from '@oblicua-canvas/format';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';

/**
 * Selección por semejanza (ADR 0049), como "Seleccionar todo con el mismo…" de Figma. Son
 * consultas: no cambian el documento ni pasan por el historial.
 */

export type SimilarCriterion =
  /** Mismo tipo y mismos rellenos, trazos, efectos, opacidad y modo de fusión. */
  | 'properties'
  | 'fill'
  | 'stroke'
  | 'effect'
  /** Textos con la misma familia, peso, estilo y tamaño. */
  | 'font'
  /** Instancias del mismo componente principal. */
  | 'instance';

type Props = Record<string, unknown>;

const isVisible = (doc: DocumentStore, id: NodeId): boolean =>
  [id, ...doc.ancestors(id)].every(
    (node) => (doc.get(node) as Props | undefined)?.visible !== false,
  );

const isLocked = (doc: DocumentStore, id: NodeId): boolean =>
  [id, ...doc.ancestors(id)].some((node) => (doc.get(node) as Props | undefined)?.locked === true);

/** Lo que define cada criterio; `undefined` si la capa no tiene esa propiedad. */
function signature(node: Props, criterion: SimilarCriterion): unknown {
  const styleIds = (node.styleIds ?? {}) as Record<string, string | undefined>;
  switch (criterion) {
    case 'fill': {
      const fills = node.fills as unknown[] | undefined;
      if (styleIds.fill) return { style: styleIds.fill };
      return fills && fills.length > 0 ? fills : undefined;
    }
    case 'stroke': {
      const strokes = node.strokes as unknown[] | undefined;
      if (styleIds.stroke) return { style: styleIds.stroke, weight: node.strokeWeight };
      return strokes && strokes.length > 0 ? { strokes, weight: node.strokeWeight } : undefined;
    }
    case 'effect': {
      const effects = node.effects as unknown[] | undefined;
      if (styleIds.effect) return { style: styleIds.effect };
      return effects && effects.length > 0 ? effects : undefined;
    }
    case 'font': {
      if (node.type !== 'text') return undefined;
      const style = (node.style ?? {}) as Props;
      return [style.fontFamily, style.fontWeight, style.fontStyle, style.fontSize];
    }
    case 'instance':
      return node.type === 'instance' ? node.componentId : undefined;
    case 'properties':
      return [
        node.type,
        node.fills ?? [],
        node.strokes ?? [],
        node.strokeWeight,
        node.effects ?? [],
        node.opacity ?? 1,
        node.blendMode ?? 'normal',
        node.styleIds ?? {},
      ];
  }
}

/**
 * Capas visibles y desbloqueadas de la página que coinciden con alguna de `sources` según el
 * criterio (también las de adentro de grupos, marcos e instancias). Incluye a las fuentes que
 * cumplen. Devuelve `[]` si ninguna fuente tiene esa propiedad.
 */
export function findSimilar(
  doc: DocumentStore,
  page: NodeId,
  sources: readonly NodeId[],
  criterion: SimilarCriterion,
): NodeId[] {
  const wanted = sources
    .map((id) => doc.get(id) as Props | undefined)
    .filter((node): node is Props => node !== undefined)
    .map((node) => signature(node, criterion))
    .filter((value) => value !== undefined);
  if (wanted.length === 0) return [];
  return doc.descendants(page).filter((id) => {
    const value = signature(doc.require(id) as Props, criterion);
    return (
      value !== undefined &&
      wanted.some((other) => jsonEqual(other as never, value as never)) &&
      isVisible(doc, id) &&
      !isLocked(doc, id)
    );
  });
}

/**
 * "Invertir selección" de Figma: las capas hermanas de las elegidas (mismo contenedor) que no
 * están elegidas, visibles y desbloqueadas. Sin selección, todas las capas de primer nivel.
 */
export function inverseSelection(
  doc: DocumentStore,
  page: NodeId,
  selection: readonly NodeId[],
): NodeId[] {
  const chosen = new Set(selection);
  const parents = new Set<NodeId>();
  for (const id of selection) {
    const parent = doc.parentOf(id);
    if (parent !== undefined) parents.add(parent);
  }
  if (parents.size === 0) parents.add(page);
  const result: NodeId[] = [];
  for (const parent of parents) {
    for (const child of doc.childrenOf(parent)) {
      if (!chosen.has(child) && isVisible(doc, child) && !isLocked(doc, child)) result.push(child);
    }
  }
  return result;
}
