import {
  type AnyNode,
  cloneJson,
  FORMAT_VERSION,
  isContainerType,
  isPlainObject,
  SceneNode,
  type SceneNodeType,
} from '@oblicua-canvas/format';
import {
  IDENTITY,
  invert,
  type Matrix,
  multiply,
  translation,
  type Vec2,
} from '../geometry/matrix';
import { type Rect, transformRect, unionRects } from '../geometry/rect';
import type { NodeId } from '../model/patch';
import { type DocumentStore, transformOf } from '../model/store';
import type { CreateInput, Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { sceneTargets } from './helpers';

/** Marca del contenido de Oblicua Canvas en el portapapeles. */
export const CLIPBOARD_KIND = 'oblicua/nodes';

/**
 * Contenido copiado: nodos de escena completos (con sus hijos) en el formato `.ocanvas`.
 * La transformación de cada nodo de primer nivel está en coordenadas de la página, así se
 * puede pegar en cualquier contenedor, página o documento.
 */
export interface ClipboardPayload {
  readonly kind: typeof CLIPBOARD_KIND;
  readonly formatVersion: string;
  readonly nodes: readonly SceneNode[];
}

/** Copia los nodos (sin sus ancestros repetidos), en el orden del documento. */
export function copyNodes(
  doc: DocumentStore,
  ids: readonly NodeId[],
): ClipboardPayload | undefined {
  const targets = sceneTargets(doc, ids);
  if (targets.length === 0) return undefined;
  const build = (id: NodeId): AnyNode => {
    const props = doc.require(id);
    return (
      isContainerType(props.type) ? { ...props, children: doc.childrenOf(id).map(build) } : props
    ) as AnyNode;
  };
  const nodes = targets.map(
    (id) => ({ ...build(id), transform: doc.worldTransform(id) }) as SceneNode,
  );
  return cloneJson({ kind: CLIPBOARD_KIND, formatVersion: FORMAT_VERSION, nodes });
}

/** Lee contenido del portapapeles; `undefined` si no es de Oblicua Canvas o no es válido. */
export function parseClipboard(value: unknown): ClipboardPayload | undefined {
  if (!isPlainObject(value) || value.kind !== CLIPBOARD_KIND) return undefined;
  if (typeof value.formatVersion !== 'string' || !Array.isArray(value.nodes)) return undefined;
  const nodes: SceneNode[] = [];
  for (const candidate of value.nodes) {
    const result = SceneNode.safeParse(candidate);
    if (!result.success) return undefined;
    nodes.push(result.data);
  }
  return nodes.length > 0
    ? { kind: CLIPBOARD_KIND, formatVersion: value.formatVersion, nodes }
    : undefined;
}

/** Caja en la página de lo copiado (sin trazos), o `undefined` si no tiene tamaño. */
export function clipboardBounds(payload: ClipboardPayload): Rect | undefined {
  const boxOf = (node: SceneNode, outer: Matrix): Rect | undefined => {
    const world = multiply(outer, nodeTransform(node));
    if ('size' in node) {
      return transformRect(world, { x: 0, y: 0, width: node.size.width, height: node.size.height });
    }
    const children = 'children' in node ? node.children : [];
    return unionRects(
      children.map((child) => boxOf(child, world)).filter((box) => box !== undefined),
    );
  };
  return unionRects(
    payload.nodes.map((node) => boxOf(node, IDENTITY)).filter((box) => box !== undefined),
  );
}

export interface PasteNodesArgs {
  payload: ClipboardPayload;
  /** Contenedor; por defecto, la página actual. */
  parent?: NodeId;
  /** Desplazamiento en la página (por ejemplo, para pegar en el centro de la vista). */
  offset?: Vec2;
}

/** Pega con ids nuevos, arriba de todo en el contenedor, y selecciona lo pegado. */
export const pasteNodes = defineCommand<PasteNodesArgs, NodeId[]>({
  id: 'nodes.paste',
  run(ctx, args) {
    const parent = args.parent ?? ctx.currentPage;
    const toParent = invert(ctx.doc.worldTransform(parent));
    if (!toParent) return [];
    const shift = translation(args.offset?.x ?? 0, args.offset?.y ?? 0);
    const pasted = args.payload.nodes.map((node) =>
      createTree(ctx.tx, node, parent, multiply(toParent, multiply(shift, nodeTransform(node)))),
    );
    ctx.select(pasted);
    return pasted;
  },
});

function nodeTransform(node: SceneNode): Matrix {
  return transformOf(node as never) ?? [1, 0, 0, 1, 0, 0];
}

function createTree(
  tx: Transaction,
  node: SceneNode,
  parent: NodeId,
  transform: Matrix | undefined,
): NodeId {
  const { id: _id, children, ...props } = node as SceneNode & { children?: SceneNode[] };
  const id = tx.create(
    node.type as SceneNodeType,
    { ...props, ...(transform ? { transform } : {}) } as unknown as CreateInput<SceneNodeType>,
    parent,
  );
  for (const child of children ?? []) createTree(tx, child, id, undefined);
  return id;
}
