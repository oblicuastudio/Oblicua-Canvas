import { canContain, isContainerType, isGroupLike } from '@oblicua-canvas/format';
import { matricesClose } from '../geometry/matrix';
import { rectsClose } from '../geometry/rect';
import type { NodeId } from '../model/patch';
import { DocumentStore } from '../model/store';

/**
 * Revisa todas las reglas del documento y devuelve los problemas encontrados
 * (vacío = documento sano). Incluye que las cachés de geometría coincidan con
 * un cálculo desde cero. Pensado para tests: recorre todo el documento.
 */
export function checkInvariants(doc: DocumentStore): string[] {
  const problems: string[] = [];
  const seen = new Set<NodeId>();

  const visit = (id: NodeId): void => {
    if (seen.has(id)) {
      problems.push(`El nodo ${id} aparece dos veces en el árbol`);
      return;
    }
    seen.add(id);
    const node = doc.get(id);
    if (!node) {
      problems.push(`El árbol menciona ${id}, que no existe`);
      return;
    }
    const children = doc.childrenOf(id);
    if (!isContainerType(node.type) && children.length > 0) {
      problems.push(`${id} (${node.type}) tiene hijos`);
    }
    if (isGroupLike(node.type) && children.length === 0) {
      problems.push(`El grupo ${id} está vacío`);
    }
    for (const child of children) {
      if (doc.parentOf(child) !== id) problems.push(`${child} no apunta a su padre ${id}`);
      const childNode = doc.get(child);
      if (childNode && !canContain(node.type, childNode.type)) {
        problems.push(`${id} (${node.type}) no puede contener a ${child} (${childNode.type})`);
      }
      visit(child);
    }
  };

  visit(doc.rootId);
  if (seen.size !== doc.size) problems.push(`Hay ${doc.size - seen.size} nodos fuera del árbol`);
  if (doc.pages().length === 0) problems.push('El documento no tiene páginas');

  const fresh = DocumentStore.fromFile(doc.toFile());
  for (const id of seen) {
    if (!matricesClose(doc.worldTransform(id), fresh.worldTransform(id), 1e-6)) {
      problems.push(`La transformación en caché de ${id} quedó desactualizada`);
    }
    const cached = doc.worldBounds(id);
    const computed = fresh.worldBounds(id);
    if ((cached === undefined) !== (computed === undefined)) {
      problems.push(`La caja en caché de ${id} quedó desactualizada`);
    } else if (cached && computed && !rectsClose(cached, computed, 1e-6)) {
      problems.push(`La caja en caché de ${id} quedó desactualizada`);
    }
  }
  return problems;
}
