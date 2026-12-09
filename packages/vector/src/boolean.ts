import type { DocumentStore, NodeId } from '@oblicua-canvas/core';
import type { BooleanOperation, NodeProps } from '@oblicua-canvas/format';
import { shapeOutline } from './commands';
import { networkRegions } from './network';
import { type PathData, transformPath } from './path';
import { roundedRectPath } from './shapes';

/**
 * Operación booleana entre áreas (PathOps). Cada operando es una lista de áreas; el
 * resultado, otra. El núcleo no la implementa: la da quien tiene un motor de geometría (en el
 * editor, CanvasKit; ver `canvasKitPathBoolean` en `@oblicua-canvas/renderer`).
 *
 * Como en Figma: `subtract` le resta al primer operando (el de más abajo) todos los demás;
 * `exclude` deja lo que cubre una cantidad impar de operandos.
 */
export type PathBoolean = (
  operation: BooleanOperation,
  operands: readonly (readonly PathData[])[],
) => PathData[];

/**
 * Áreas que aporta un nodo a una operación booleana, en su propio espacio. Las formas, su
 * contorno; los vectores, sus regiones; los grupos, las de sus hijos; las operaciones
 * booleanas, su resultado. Las líneas, los vectores abiertos, los textos y lo oculto no
 * aportan área.
 */
export function nodeAreas(doc: DocumentStore, id: NodeId, pathOps?: PathBoolean): PathData[] {
  const node = doc.get(id);
  if (!node || !('visible' in node) || !node.visible) return [];
  switch (node.type) {
    case 'boolean':
      return booleanResult(doc, id, pathOps);
    case 'group':
      return doc.childrenOf(id).flatMap((child) => childAreas(doc, child, pathOps));
    case 'frame':
    case 'component':
    case 'componentSet':
    case 'instance':
      return [
        {
          commands: roundedRectPath(node.size.width, node.size.height, radii(node.cornerRadius)),
          fillRule: 'nonzero',
        },
      ];
    case 'vector':
      return networkRegions(node.network);
    case 'text':
    case 'line':
      return [];
    default: {
      const outline = shapeOutline(node as NodeProps);
      return outline && !outline.open ? [{ commands: outline.commands, fillRule: 'nonzero' }] : [];
    }
  }
}

/** Las áreas de un hijo, llevadas al espacio de su contenedor. */
function childAreas(doc: DocumentStore, id: NodeId, pathOps?: PathBoolean): PathData[] {
  const node = doc.get(id);
  if (!node || !('transform' in node)) return [];
  const transform = node.transform;
  return nodeAreas(doc, id, pathOps).map((area) => ({
    fillRule: area.fillRule,
    commands: transformPath(transform, area.commands),
  }));
}

/**
 * Forma de una operación booleana, en su espacio: la combinación de las áreas de sus hijos.
 * Sin motor de geometría se aproxima juntando todas las áreas (lo que daría la unión).
 */
export function booleanResult(doc: DocumentStore, id: NodeId, pathOps?: PathBoolean): PathData[] {
  const node = doc.get(id);
  if (node?.type !== 'boolean') return [];
  const operands = doc
    .childrenOf(id)
    .map((child) => childAreas(doc, child, pathOps))
    .filter((areas) => areas.length > 0);
  if (operands.length === 0) return [];
  if (!pathOps) return operands.flat();
  return pathOps(node.booleanOperation, operands);
}

function radii(radius: number | readonly [number, number, number, number]) {
  return typeof radius === 'number'
    ? ([radius, radius, radius, radius] as const)
    : ([...radius] as unknown as readonly [number, number, number, number]);
}
