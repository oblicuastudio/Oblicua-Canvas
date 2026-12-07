import type { NodeProps, VectorNetwork } from '@oblik/format';
import { isGroupLike } from '@oblik/format';
import { IDENTITY, invert, type Matrix, multiply, scaling } from '../geometry/matrix';
import type { NodeId } from '../model/patch';
import { transformOf } from '../model/store';
import type { Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';

export interface TransformNodesArgs {
  /** Por defecto, la selección. */
  ids?: readonly NodeId[];
  /** Transformación a aplicar, en coordenadas de la página (después de la que ya tienen). */
  matrix: Matrix;
}

/**
 * Aplica una transformación de la página a cada nodo: sirve para mover, redimensionar y
 * rotar, de uno o de varios a la vez. Como en Figma, la escala no queda en la
 * transformación: cambia el tamaño (`size`), así los trazos y los radios no se deforman.
 *
 * - Formas y marcos: cambia `size`; los hijos de un marco no se tocan (quedan anclados
 *   arriba a la izquierda hasta que existan las constraints).
 * - Grupos: no tienen tamaño; la escala pasa a sus hijos.
 * - Vectores: también se escalan los vértices y las tangentes de la red.
 * - Textos, como en Figma: cambiar solo el ancho de un texto automático lo deja con alto
 *   automático (el alto se vuelve a medir); cambiar el alto lo pasa a tamaño fijo.
 */
export const transformNodes = defineCommand<TransformNodesArgs>({
  id: 'nodes.transform',
  run(ctx, args) {
    const { doc, tx } = ctx;
    for (const id of sceneTargets(doc, args.ids ?? ctx.selection)) {
      const parent = doc.parentOf(id);
      const local = transformOf(doc.require(id));
      if (parent === undefined || !local) continue;
      const parentWorld = doc.worldTransform(parent);
      const toParent = invert(parentWorld);
      if (!toParent) continue;
      // Nuevo local = P⁻¹ · M · P · L (P: mundo del contenedor, L: local actual).
      applyLocal(tx, id, multiply(toParent, multiply(args.matrix, multiply(parentWorld, local))));
    }
  },
});

/** Menor escala que se distingue de cero. */
const EPSILON = 1e-9;

/**
 * Deja al nodo con la transformación `desired` (relativa a su contenedor), pasando la
 * escala nueva respecto de la actual a su tamaño o, en un grupo, a sus hijos.
 */
function applyLocal(tx: Transaction, id: NodeId, desired: Matrix): void {
  const doc = tx.doc;
  const node = doc.require(id);
  const current = transformOf(node) ?? IDENTITY;
  const sx = columnScale(desired, current, 0);
  const sy = columnScale(desired, current, 1);
  const transform = withoutScale(desired, current, sx, sy);
  tx.set(id, 'transform', transform);

  if (isGroupLike(node.type)) {
    const pushed = scaling(sx, sy);
    for (const child of [...doc.childrenOf(id)]) {
      const childLocal = transformOf(doc.require(child));
      if (childLocal) applyLocal(tx, child, multiply(pushed, childLocal));
    }
    return;
  }
  if (sx === 1 && sy === 1) return;
  resize(tx, node, sx, sy);
}

/** Cuánto cambia el largo de una columna (eje x: 0, eje y: 1) respecto de la transformación actual. */
function columnScale(desired: Matrix, current: Matrix, axis: 0 | 1): number {
  const before = Math.hypot(...column(current, axis));
  const after = Math.hypot(...column(desired, axis));
  if (before < EPSILON) return 1;
  const scale = after / before;
  // Sin cambio real (errores de coma flotante al rotar o mover): se deja exacto.
  return Math.abs(scale - 1) < 1e-9 ? 1 : scale;
}

/** `desired` con sus columnas al largo de las actuales (la escala sobrante va al tamaño). */
function withoutScale(desired: Matrix, current: Matrix, sx: number, sy: number): Matrix {
  const scaled = (axis: 0 | 1, scale: number): [number, number] => {
    const [x, y] = column(desired, axis);
    // Tamaño cero en ese eje: se conserva la dirección que tenía.
    return scale > EPSILON ? [x / scale, y / scale] : column(current, axis);
  };
  const [a, b] = scaled(0, sx);
  const [c, d] = scaled(1, sy);
  return [a, b, c, d, tidy(desired[4]), tidy(desired[5])];
}

/**
 * Redondea a millonésimas: los productos de matrices dejan restos como 459,99999999999994,
 * que no aportan nada y se verían en el panel de propiedades.
 */
function tidy(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Columna de la parte lineal: la imagen del eje x (0) o del eje y (1). */
function column(m: Matrix, axis: 0 | 1): [number, number] {
  return axis === 0 ? [m[0], m[1]] : [m[2], m[3]];
}

function resize(tx: Transaction, node: NodeProps, sx: number, sy: number): void {
  if (!('size' in node)) return;
  tx.set(node.id, 'size', {
    width: tidy(node.size.width * sx),
    height: tidy(node.size.height * sy),
  });
  if (node.type === 'vector') tx.set(node.id, 'network', scaleNetwork(node.network, sx, sy));
  if (node.type === 'text' && node.autoResize !== 'none') {
    tx.set(node.id, 'autoResize', sy === 1 ? 'height' : 'none');
  }
}

function scaleNetwork(network: VectorNetwork, sx: number, sy: number): VectorNetwork {
  return {
    ...network,
    vertices: network.vertices.map((vertex) => ({ ...vertex, x: vertex.x * sx, y: vertex.y * sy })),
    segments: network.segments.map((segment) => ({
      ...segment,
      tangentStart: { x: segment.tangentStart.x * sx, y: segment.tangentStart.y * sy },
      tangentEnd: { x: segment.tangentEnd.x * sx, y: segment.tangentEnd.y * sy },
    })),
  };
}
