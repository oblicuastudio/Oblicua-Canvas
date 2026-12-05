import { formatPath, type Issue, type IssuePath } from './issues';
import type { DocumentNode, PageNode, SceneNode } from './schema/nodes';

/**
 * Validaciones que el esquema no puede expresar: identificadores únicos en todo el
 * documento e índices de redes vectoriales dentro de rango.
 */
export function validateReferences(document: DocumentNode): Issue[] {
  const issues: Issue[] = [];
  const firstSeen = new Map<string, IssuePath>();

  const visit = (node: DocumentNode | PageNode | SceneNode, path: IssuePath): void => {
    const previous = firstSeen.get(node.id);
    if (previous) {
      issues.push({
        code: 'duplicate-id',
        path: [...path, 'id'],
        message: `El id "${node.id}" se repite; ya se usa en ${formatPath(previous)}`,
      });
    } else {
      firstSeen.set(node.id, path);
    }

    if (node.type === 'vector') {
      const { vertices, segments, regions } = node.network;
      segments.forEach((segment, i) => {
        for (const end of ['start', 'end'] as const) {
          if (segment[end] >= vertices.length) {
            issues.push({
              code: 'invalid-reference',
              path: [...path, 'network', 'segments', i, end],
              message: `El segmento apunta al vértice ${segment[end]}, pero la red tiene ${vertices.length}`,
            });
          }
        }
      });
      regions.forEach((region, r) => {
        region.loops.forEach((loop, l) => {
          loop.forEach((segmentIndex, s) => {
            if (segmentIndex >= segments.length) {
              issues.push({
                code: 'invalid-reference',
                path: [...path, 'network', 'regions', r, 'loops', l, s],
                message: `El bucle usa el segmento ${segmentIndex}, pero la red tiene ${segments.length}`,
              });
            }
          });
        });
      });
    }

    if ('children' in node) {
      node.children.forEach((child, i) => {
        visit(child, [...path, 'children', i]);
      });
    }
  };

  visit(document, ['document']);
  return issues;
}
