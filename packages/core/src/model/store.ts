import {
  type AnyNode,
  canContain,
  cloneJson,
  compareVersions,
  type DocumentNode,
  FORMAT_VERSION,
  isContainerType,
  isGroupLike,
  jsonEqual,
  type NodeInputOf,
  type NodeProps,
  type NodeType,
  type OblicuaFile,
  parseNodeProps,
  parsePropertyValue,
  parseVersion,
  restoreUnknownFields,
} from '@oblicua-canvas/format';
import { IDENTITY, type Matrix, multiply } from '../geometry/matrix';
import { type Rect, transformRect, unionRects } from '../geometry/rect';
import { ModelError } from './errors';
import type { NodeId, Patch } from './patch';

export interface AppliedPatch {
  /** El parche tal como quedó aplicado (valores validados y completados). */
  readonly applied: Patch;
  /** Parches que lo revierten, a aplicar en este orden. */
  readonly inverse: readonly Patch[];
}

/** Propiedades que cambian la caja envolvente del nodo (además de `transform`). */
const BOUNDS_KEYS = new Set(['size']);

const NO_CHILDREN: readonly NodeId[] = [];

/** Transformación local de un nodo, o `undefined` si su tipo no tiene (página, documento). */
export function transformOf(node: NodeProps): Matrix | undefined {
  return 'transform' in node ? node.transform : undefined;
}

/**
 * Documento en memoria: un mapa plano de nodos con sus relaciones padre/hijos y
 * cachés de geometría. Solo cambia aplicando parches. Los objetos de nodo nunca se
 * modifican en el lugar: cada cambio crea uno nuevo, así se pueden compartir sin copiar.
 */
export class DocumentStore {
  private readonly nodes = new Map<NodeId, NodeProps>();
  private readonly parents = new Map<NodeId, NodeId>();
  private readonly childLists = new Map<NodeId, NodeId[]>();
  private readonly nodeVersions = new Map<NodeId, number>();
  private readonly transformCache = new Map<NodeId, Matrix>();
  private readonly boundsCache = new Map<NodeId, Rect | null>();
  private currentVersion = 0;
  readonly rootId: NodeId;
  private readonly formatVersion: string;
  private readonly generator: string | undefined;

  private constructor(rootId: NodeId, formatVersion: string, generator: string | undefined) {
    this.rootId = rootId;
    this.formatVersion = formatVersion;
    this.generator = generator;
  }

  /** Arma el documento a partir de un archivo ya validado (por ejemplo, con `parseOblicua`). */
  static fromFile(file: OblicuaFile): DocumentStore {
    const document = cloneJson(file.document);
    const store = new DocumentStore(document.id, file.formatVersion, file.generator);
    const visit = (node: AnyNode, parent: NodeId | undefined): void => {
      const { children, ...props } = node as AnyNode & { children?: AnyNode[] };
      if (store.nodes.has(node.id)) {
        throw new ModelError('duplicate-id', `El id "${node.id}" se repite en el archivo`);
      }
      store.nodes.set(node.id, props as NodeProps);
      if (parent !== undefined) store.parents.set(node.id, parent);
      if (isContainerType(node.type))
        store.childLists.set(
          node.id,
          (children ?? []).map((c) => c.id),
        );
      for (const child of children ?? []) visit(child, node.id);
    };
    visit(document, undefined);
    return store;
  }

  /**
   * Devuelve el documento como archivo del formato (copia independiente).
   * Sin `generator`, conserva el del archivo original.
   */
  toFile(generator: string | undefined = this.generator): OblicuaFile {
    const build = (id: NodeId): AnyNode => {
      const props = this.require(id);
      const children = this.childLists.get(id);
      return (children ? { ...props, children: children.map(build) } : props) as AnyNode;
    };
    const own = parseVersion(this.formatVersion);
    const current = parseVersion(FORMAT_VERSION);
    const version =
      own && current && compareVersions(own, current) > 0 ? this.formatVersion : FORMAT_VERSION;
    return cloneJson({
      formatVersion: version,
      ...(generator ? { generator } : {}),
      document: build(this.rootId) as DocumentNode,
    });
  }

  // ── Lectura ──────────────────────────────────────────────────────────────────

  /** Crece con cada cambio aplicado. Sirve para saber si hay que volver a leer. */
  get version(): number {
    return this.currentVersion;
  }

  get size(): number {
    return this.nodes.size;
  }

  ids(): IterableIterator<NodeId> {
    return this.nodes.keys();
  }

  has(id: NodeId): boolean {
    return this.nodes.has(id);
  }

  get(id: NodeId): NodeProps | undefined {
    return this.nodes.get(id);
  }

  require(id: NodeId): NodeProps {
    const node = this.nodes.get(id);
    if (!node) throw new ModelError('not-found', `No existe el nodo "${id}"`);
    return node;
  }

  typeOf(id: NodeId): NodeType {
    return this.require(id).type;
  }

  parentOf(id: NodeId): NodeId | undefined {
    return this.parents.get(id);
  }

  /** Hijos en orden de pintado. Es la lista interna: no la guardes, cambia con el documento. */
  childrenOf(id: NodeId): readonly NodeId[] {
    return this.childLists.get(id) ?? NO_CHILDREN;
  }

  indexOf(id: NodeId): number {
    const parent = this.parents.get(id);
    return parent === undefined ? -1 : this.childrenOf(parent).indexOf(id);
  }

  pages(): readonly NodeId[] {
    return this.childrenOf(this.rootId);
  }

  /** Página que contiene al nodo (la propia página si es una); `undefined` para el documento. */
  pageOf(id: NodeId): NodeId | undefined {
    let current: NodeId | undefined = id;
    while (current !== undefined) {
      const parent = this.parents.get(current);
      if (parent === this.rootId) return current;
      current = parent;
    }
    return undefined;
  }

  /** Ancestros del más cercano al más lejano (incluye el documento). */
  ancestors(id: NodeId): NodeId[] {
    const result: NodeId[] = [];
    let current = this.parents.get(id);
    while (current !== undefined) {
      result.push(current);
      current = this.parents.get(current);
    }
    return result;
  }

  isAncestorOf(ancestor: NodeId, id: NodeId): boolean {
    let current = this.parents.get(id);
    while (current !== undefined) {
      if (current === ancestor) return true;
      current = this.parents.get(current);
    }
    return false;
  }

  /** Descendientes en preorden (padres antes que hijos), sin incluir al nodo. */
  descendants(id: NodeId): NodeId[] {
    const result: NodeId[] = [];
    const stack = [...this.childrenOf(id)].reverse();
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
      result.push(current);
      const children = this.childLists.get(current);
      if (children)
        for (let i = children.length - 1; i >= 0; i--) stack.push(children[i] as NodeId);
    }
    return result;
  }

  /** Versión de un nodo: crece cuando cambian sus propiedades o sus hijos. */
  nodeVersion(id: NodeId): number {
    return this.nodeVersions.get(id) ?? 0;
  }

  // ── Geometría ────────────────────────────────────────────────────────────────

  /** Transformación del nodo al espacio de la página. */
  worldTransform(id: NodeId): Matrix {
    const cached = this.transformCache.get(id);
    if (cached) return cached;
    const local = transformOf(this.require(id)) ?? IDENTITY;
    const parent = this.parents.get(id);
    const world = parent === undefined ? local : multiply(this.worldTransform(parent), local);
    this.transformCache.set(id, world);
    return world;
  }

  /**
   * Caja del nodo en su propio espacio. Para formas y marcos es su tamaño; para grupos,
   * la unión de sus hijos. Páginas y documento no tienen caja.
   */
  localBounds(id: NodeId): Rect | undefined {
    const node = this.require(id);
    if ('size' in node) return { x: 0, y: 0, width: node.size.width, height: node.size.height };
    if (!isGroupLike(node.type)) return undefined;
    const boxes: Rect[] = [];
    for (const child of this.childrenOf(id)) {
      const box = this.localBounds(child);
      const transform = transformOf(this.require(child));
      if (box && transform) boxes.push(transformRect(transform, box));
    }
    return unionRects(boxes);
  }

  /** Caja alineada a los ejes en el espacio de la página. No incluye trazos ni efectos. */
  worldBounds(id: NodeId): Rect | undefined {
    const cached = this.boundsCache.get(id);
    if (cached !== undefined) return cached ?? undefined;
    const node = this.require(id);
    let bounds: Rect | undefined;
    if (isGroupLike(node.type)) {
      const boxes = this.childrenOf(id)
        .map((child) => this.worldBounds(child))
        .filter((box): box is Rect => box !== undefined);
      bounds = unionRects(boxes);
    } else {
      const local = this.localBounds(id);
      bounds = local ? transformRect(this.worldTransform(id), local) : undefined;
    }
    this.boundsCache.set(id, bounds ?? null);
    return bounds;
  }

  // ── Escritura ────────────────────────────────────────────────────────────────

  /**
   * Aplica un parche. Valida todo antes de modificar: si lanza, el documento queda igual.
   * Devuelve `undefined` si el parche no cambia nada.
   */
  apply(patch: Patch): AppliedPatch | undefined {
    switch (patch.op) {
      case 'create':
        return this.applyCreate(patch);
      case 'delete':
        return this.applyDelete(patch);
      case 'set':
        return this.applySet(patch);
      case 'move':
        return this.applyMove(patch);
    }
  }

  private applyCreate(patch: Extract<Patch, { op: 'create' }>): AppliedPatch {
    const { node, parent, index } = patch;
    if ('children' in node) {
      throw new ModelError('invalid-operation', 'Un parche "create" no puede traer hijos');
    }
    if (this.nodes.has(node.id)) {
      throw new ModelError('duplicate-id', `Ya existe un nodo con id "${node.id}"`);
    }
    const parentNode = this.require(parent);
    if (!canContain(parentNode.type, node.type)) {
      throw new ModelError(
        'invalid-parent',
        `Un nodo "${parentNode.type}" no puede contener un "${node.type}"`,
      );
    }
    const siblings = this.childListOf(parent);
    checkIndex(index, siblings.length);
    const props = this.parseProps(node);

    this.nodes.set(props.id, props);
    this.parents.set(props.id, parent);
    if (isContainerType(props.type)) this.childLists.set(props.id, []);
    siblings.splice(index, 0, props.id);
    this.touch(props.id);
    this.touch(parent);
    this.invalidateAncestorBounds(props.id);

    return {
      applied: { op: 'create', node: props, parent, index },
      inverse: [{ op: 'delete', id: props.id }],
    };
  }

  private applyDelete(patch: Extract<Patch, { op: 'delete' }>): AppliedPatch {
    const { id } = patch;
    if (id === this.rootId) throw new ModelError('root', 'No se puede eliminar el documento');
    this.require(id);
    const parent = this.parentOrThrow(id);
    const subtree = [id, ...this.descendants(id)];
    // Al deshacer se recrea en preorden: cada padre antes que sus hijos, en su posición.
    const inverse: Patch[] = subtree.map((nodeId) => {
      const nodeParent = this.parentOrThrow(nodeId);
      return {
        op: 'create',
        node: this.require(nodeId),
        parent: nodeParent,
        index: this.childrenOf(nodeParent).indexOf(nodeId),
      };
    });

    this.invalidateAncestorBounds(id);
    this.invalidateSubtree(id);
    const siblings = this.childListOf(parent);
    siblings.splice(siblings.indexOf(id), 1);
    for (const nodeId of subtree) {
      this.nodes.delete(nodeId);
      this.parents.delete(nodeId);
      this.childLists.delete(nodeId);
      this.nodeVersions.delete(nodeId);
    }
    this.touch(parent);

    return { applied: { op: 'delete', id }, inverse };
  }

  private applySet(patch: Extract<Patch, { op: 'set' }>): AppliedPatch | undefined {
    const { id, key, value } = patch;
    const node = this.require(id);
    let parsed: unknown;
    try {
      parsed = restoreUnknownFields(parsePropertyValue(node.type, key, value), value);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ModelError('invalid-property', `Valor inválido para "${key}": ${detail}`);
    }
    const previous = (node as Readonly<Record<string, unknown>>)[key];
    if (jsonEqual(previous, parsed)) return undefined;

    // Quitar una propiedad opcional (por ejemplo, al deshacer el primer estilo aplicado) borra
    // la clave: si quedara con `undefined`, el nodo ya no sería igual al de antes.
    const next: Record<string, unknown> = { ...node, [key]: parsed };
    if (parsed === undefined) delete next[key];
    this.nodes.set(id, next as NodeProps);
    this.touch(id);
    if (key === 'transform') {
      this.invalidateSubtree(id);
      this.invalidateAncestorBounds(id);
    } else if (BOUNDS_KEYS.has(key)) {
      this.boundsCache.delete(id);
      this.invalidateAncestorBounds(id);
    }

    return {
      applied: { op: 'set', id, key, value: parsed },
      inverse: [{ op: 'set', id, key, value: previous }],
    };
  }

  private applyMove(patch: Extract<Patch, { op: 'move' }>): AppliedPatch | undefined {
    const { id, parent, index } = patch;
    if (id === this.rootId) throw new ModelError('root', 'No se puede mover el documento');
    const node = this.require(id);
    const target = this.require(parent);
    if (!canContain(target.type, node.type)) {
      throw new ModelError(
        'invalid-parent',
        `Un nodo "${target.type}" no puede contener un "${node.type}"`,
      );
    }
    if (parent === id || this.isAncestorOf(id, parent)) {
      throw new ModelError('cycle', 'Un nodo no puede quedar dentro de sí mismo');
    }
    const oldParent = this.parentOrThrow(id);
    const oldSiblings = this.childListOf(oldParent);
    const oldIndex = oldSiblings.indexOf(id);
    const newSiblings = this.childListOf(parent);
    checkIndex(index, newSiblings.length - (oldParent === parent ? 1 : 0));
    if (oldParent === parent && oldIndex === index) return undefined;

    this.invalidateAncestorBounds(id);
    oldSiblings.splice(oldIndex, 1);
    newSiblings.splice(index, 0, id);
    this.parents.set(id, parent);
    this.invalidateSubtree(id);
    this.invalidateAncestorBounds(id);
    this.touch(id);
    this.touch(oldParent);
    if (parent !== oldParent) this.touch(parent);

    return {
      applied: { op: 'move', id, parent, index },
      inverse: [{ op: 'move', id, parent: oldParent, index: oldIndex }],
    };
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private parseProps(node: NodeProps): NodeProps {
    try {
      const parsed = parseNodeProps(node.type, node as NodeInputOf<NodeType>) as NodeProps;
      return restoreUnknownFields(parsed, node);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ModelError('invalid-property', `Nodo "${node.id}" inválido: ${detail}`);
    }
  }

  private childListOf(id: NodeId): NodeId[] {
    const list = this.childLists.get(id);
    if (!list) throw new ModelError('invalid-parent', `El nodo "${id}" no puede tener hijos`);
    return list;
  }

  private parentOrThrow(id: NodeId): NodeId {
    const parent = this.parents.get(id);
    if (parent === undefined) throw new ModelError('root', `El nodo "${id}" no tiene padre`);
    return parent;
  }

  private touch(id: NodeId): void {
    this.nodeVersions.set(id, (this.nodeVersions.get(id) ?? 0) + 1);
    this.currentVersion++;
  }

  private invalidateSubtree(id: NodeId): void {
    if (this.transformCache.size === 0 && this.boundsCache.size === 0) return;
    const stack = [id];
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
      this.transformCache.delete(current);
      this.boundsCache.delete(current);
      const children = this.childLists.get(current);
      if (children) stack.push(...children);
    }
  }

  private invalidateAncestorBounds(id: NodeId): void {
    if (this.boundsCache.size === 0) return;
    for (
      let current = this.parents.get(id);
      current !== undefined;
      current = this.parents.get(current)
    ) {
      this.boundsCache.delete(current);
    }
  }
}

function checkIndex(index: number, max: number): void {
  if (!Number.isInteger(index) || index < 0 || index > max) {
    throw new ModelError('invalid-index', `Posición ${index} fuera de rango (0 a ${max})`);
  }
}
