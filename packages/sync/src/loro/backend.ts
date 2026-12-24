import type {
  ChangeEvent,
  DocBackend,
  NodeId,
  Patch,
  RemoteChange,
  Transaction,
} from '@oblicua-canvas/core';
import { type NodeProps, propertySchema } from '@oblicua-canvas/format';
import type { LoroDoc, LoroEventBatch, LoroTree, LoroTreeNode, TreeID } from 'loro-crdt';
import { aliveChildren, documentRoot, nodesTree, TREE_NAME } from './document';
import { pickSurvivor, removeAllDuplicates } from './duplicates';
import { readProp, readProps, writeProp } from './keyed';

/** Origen con el que se registran en Loro los cambios hechos en esta sesión. */
export const LOCAL_ORIGIN = 'oblicua-canvas:local';

/** Origen de las reparaciones que hace el propio backend (por ejemplo, ids repetidos). */
const REPAIR_ORIGIN = 'oblicua-canvas:reparar';

export interface LoroBackendOptions {
  /**
   * Recibe los errores al aplicar cambios sincronizados (después de intentar recuperarse
   * con una reconciliación completa). Por defecto se informan con `console.error`.
   */
  onError?: ((error: unknown) => void) | undefined;
}

/**
 * Conecta una sesión de `core` con un documento Loro (ADR 0005 y 0019).
 *
 * - Cambios locales: cada parche se traduce a una operación de Loro y cada evento de
 *   cambio se confirma como un commit.
 * - Cambios importados (otras pestañas, el servidor): no se traducen evento por evento,
 *   porque con concurrencia Loro emite secuencias intermedias (por ejemplo, crear y borrar
 *   el mismo nodo). Se **reconcilia**: se compara el estado final de Loro con el modelo y se
 *   aplica solo la diferencia neta, de arriba hacia abajo, en una transacción.
 */
export class LoroBackend implements DocBackend {
  readonly doc: LoroDoc;
  private readonly tree: LoroTree;
  private readonly treeIds = new Map<NodeId, TreeID>();
  private readonly nodeIds = new Map<TreeID, NodeId>();
  private onRemote: ((change: RemoteChange) => void) | undefined;
  private readonly unsubscribeLoro: () => void;
  private readonly onError: ((error: unknown) => void) | undefined;

  constructor(doc: LoroDoc, options: LoroBackendOptions = {}) {
    this.doc = doc;
    this.onError = options.onError;
    this.tree = nodesTree(doc);
    for (const node of this.tree.getNodes({ withDeleted: false })) this.indexNode(node);
    this.unsubscribeLoro = doc.subscribe((batch) => this.handleBatch(batch));
  }

  // ── DocBackend ───────────────────────────────────────────────────────────────

  pushLocal(event: ChangeEvent): void {
    if (event.patches.length === 0) return;
    for (const patch of event.patches) this.applyLocal(patch);
    this.doc.commit({ origin: LOCAL_ORIGIN });
  }

  subscribe(onRemote: (change: RemoteChange) => void): () => void {
    this.onRemote = onRemote;
    return () => {
      if (this.onRemote === onRemote) this.onRemote = undefined;
    };
  }

  dispose(): void {
    this.unsubscribeLoro();
    this.onRemote = undefined;
  }

  // ── Local → Loro ─────────────────────────────────────────────────────────────

  private applyLocal(patch: Patch): void {
    switch (patch.op) {
      case 'create': {
        const node = this.tree.createNode(this.treeIdOf(patch.parent), patch.index);
        for (const [key, value] of Object.entries(patch.node)) writeProp(node.data, key, value);
        this.remember(patch.node.id, node.id);
        break;
      }
      case 'delete': {
        // Borrar algo que ya está borrado (por ejemplo, dos reparaciones a la vez) no cambia nada.
        const treeId = this.treeIdOf(patch.id);
        if (this.isAlive(treeId)) this.tree.delete(treeId);
        break;
      }
      case 'set':
        // Quitar una propiedad opcional (`undefined`) es borrar la clave: Loro no guarda `undefined`.
        // Las listas por id (variables, estilos…) escriben solo lo que cambió (ADR 0046).
        writeProp(this.nodeOf(patch.id).data, patch.key, patch.value);
        break;
      case 'move':
        this.tree.move(this.treeIdOf(patch.id), this.treeIdOf(patch.parent), patch.index);
        break;
    }
  }

  /**
   * Vuelve a leer todo el árbol de Loro en el modelo, como un cambio ajeno (no entra en el
   * historial de deshacer). Para cambios hechos en Loro sin pasar por la sesión, como restaurar
   * una versión.
   */
  reconcileFromLoro(): void {
    this.onRemote?.((tx) => this.reconcileAll(tx));
  }

  // ── Loro → modelo ────────────────────────────────────────────────────────────

  private handleBatch(batch: LoroEventBatch): void {
    if (batch.by === 'local') return;
    const targets = new Set<TreeID>();
    const changedKeys = new Map<TreeID, Set<string>>();
    for (const event of batch.events) {
      if (event.diff.type === 'tree') {
        for (const item of event.diff.diff) targets.add(item.target);
        continue;
      }
      if (event.path[0] !== TREE_NAME || event.path.length < 2) continue;
      // Datos de un nodo (`[nodes, nodo]`) o un contenedor dentro de ellos (`[nodes, nodo, clave, …]`,
      // las listas por id del ADR 0046): lo que cambió es esa propiedad del nodo.
      const treeId = event.path[1] as TreeID;
      const keys = changedKeys.get(treeId) ?? new Set<string>();
      if (event.path.length > 2) keys.add(String(event.path[2]));
      else if (event.diff.type === 'map')
        for (const key of Object.keys(event.diff.updated)) keys.add(key);
      changedKeys.set(treeId, keys);
    }
    // Se leen los valores finales (no los del evento): así llegan al modelo como listas y
    // registros, no como contenedores de Loro.
    const updates = new Map<TreeID, Record<string, unknown>>();
    for (const [treeId, keys] of changedKeys) {
      const node = this.tree.getNodeByID(treeId);
      if (!node || node.isDeleted()) continue;
      const values: Record<string, unknown> = {};
      for (const key of keys) values[key] = readProp(node.data, key);
      updates.set(treeId, values);
    }
    if (targets.size === 0 && updates.size === 0) return;
    // Loro atrapa las excepciones de sus callbacks: si no se manejan acá, el modelo quedaría
    // desincronizado sin que nadie se entere. Ante un fallo se reconcilia todo el árbol.
    try {
      this.resolveDuplicates(targets, updates);
      this.onRemote?.((tx) => this.reconcile(tx, targets, updates));
    } catch (error) {
      this.reportError(error);
      try {
        this.onRemote?.((tx) => this.reconcileAll(tx));
      } catch (fatal) {
        this.reportError(fatal);
      }
    }
  }

  /**
   * Si lo importado trajo un nodo con un id que ya tiene otro nodo vivo (dos personas
   * deshicieron el mismo borrado), se conserva el primero en orden del documento y se borran
   * las demás copias. El sobreviviente pasa a ser el nodo de ese id y se reconcilia completo.
   */
  private resolveDuplicates(
    targets: Set<TreeID>,
    updates: Map<TreeID, Record<string, unknown>>,
  ): void {
    const conflicts = new Map<NodeId, Set<TreeID>>();
    for (const treeId of targets) {
      const node = this.tree.getNodeByID(treeId);
      if (!node || node.isDeleted()) continue;
      const id = node.data.get('id');
      if (typeof id !== 'string') continue;
      const current = this.treeIds.get(id);
      if (current !== undefined && current !== treeId && this.isAlive(current)) {
        conflicts.set(id, (conflicts.get(id) ?? new Set([current])).add(treeId));
      }
    }
    if (conflicts.size === 0) return;

    for (const copies of conflicts.values()) {
      const alive = [...copies]
        .map((treeId) => this.tree.getNodeByID(treeId))
        .filter((node): node is LoroTreeNode => node !== undefined && !node.isDeleted());
      const survivor = pickSurvivor(alive);
      if (!survivor) continue;
      for (const copy of alive)
        if (copy !== survivor && !copy.isDeleted()) this.tree.delete(copy.id);
      const stack = [survivor];
      for (let node = stack.pop(); node; node = stack.pop()) {
        this.indexNode(node);
        targets.add(node.id);
        updates.set(node.id, readProps(node.data));
        stack.push(...aliveChildren(node));
      }
    }
    this.doc.commit({ origin: REPAIR_ORIGIN });
  }

  /** Reconciliación completa: todos los nodos de Loro y del modelo, con todas sus propiedades. */
  private reconcileAll(tx: Transaction): void {
    const root = documentRoot(this.doc);
    if (root && removeAllDuplicates(this.tree, root) > 0)
      this.doc.commit({ origin: REPAIR_ORIGIN });
    const targets = new Set<TreeID>();
    const updates = new Map<TreeID, Record<string, unknown>>();
    for (const node of this.tree.getNodes({ withDeleted: false })) {
      targets.add(node.id);
      updates.set(node.id, readProps(node.data));
      this.indexNode(node);
    }
    for (const id of tx.doc.ids()) {
      const treeId = this.treeIds.get(id);
      if (treeId !== undefined) targets.add(treeId);
    }
    this.reconcile(tx, targets, updates);
  }

  private reportError(error: unknown): void {
    if (this.onError) this.onError(error);
    else console.error('Oblicua Canvas: no se pudo aplicar un cambio sincronizado', error);
  }

  private reconcile(
    tx: Transaction,
    targets: ReadonlySet<TreeID>,
    updates: ReadonlyMap<TreeID, Record<string, unknown>>,
  ): void {
    const doc = tx.doc;

    // 1. Eliminados: los que el modelo tiene y en Loro ya no están vivos (solo los de más arriba).
    //    Se mira el nodo vigente de cada id: una copia descartada no borra al sobreviviente.
    const deleted = new Set<NodeId>();
    for (const treeId of targets) {
      const id = this.nodeIds.get(treeId);
      if (id === undefined || !doc.has(id)) continue;
      const current = this.treeIds.get(id);
      const stillAlive = this.isAlive(treeId) || (current !== undefined && this.isAlive(current));
      if (!stillAlive) deleted.add(id);
    }
    for (const id of deleted) {
      // Si ya se eliminó junto con un ancestro de este mismo lote, no queda nada que hacer.
      if (doc.has(id)) tx.apply({ op: 'delete', id });
    }

    // 2. Estructura: se reconcilian los hijos de cada contenedor afectado, de arriba hacia abajo,
    //    así cada padre ya está en su lugar cuando se ubican sus hijos (y no se forman ciclos).
    const pending = new Map<TreeID, number>();
    for (const treeId of targets) {
      const parent = this.isAlive(treeId) ? this.tree.getNodeByID(treeId)?.parent() : undefined;
      if (parent) pending.set(parent.id, this.depth(parent));
    }
    const created = new Set<NodeId>();
    // Tope de vueltas: cada contenedor se procesa pocas veces; si se pasa, hay un error.
    let budget = 4 * (doc.size + this.tree.getNodes({ withDeleted: false }).length) + 16;
    while (pending.size > 0) {
      if (--budget < 0) throw new Error('La reconciliación con Loro no terminó');
      const [parentTreeId] = [...pending.entries()].reduce((a, b) => (b[1] < a[1] ? b : a));
      const depth = pending.get(parentTreeId) as number;
      pending.delete(parentTreeId);
      const parent = this.tree.getNodeByID(parentTreeId);
      const parentId = this.nodeIds.get(parentTreeId);
      if (!parent || parentId === undefined || !doc.has(parentId)) continue;

      const finalChildren = aliveChildren(parent);
      const finalIds = new Set<NodeId>();
      finalChildren.forEach((child, index) => {
        const id = this.idOf(child);
        finalIds.add(id);
        if (!doc.has(id)) {
          const props = readProps(child.data) as NodeProps;
          tx.apply({ op: 'create', node: props, parent: parentId, index });
          created.add(id);
          if ((child.children() ?? []).length > 0) pending.set(child.id, depth + 1);
        } else if (doc.parentOf(id) !== parentId || doc.indexOf(id) !== index) {
          tx.apply({ op: 'move', id, parent: parentId, index });
        }
      });

      // Hijos que el modelo tiene de más: Loro no siempre menciona los cambios implícitos
      // (por ejemplo, un nodo borrado dentro de un contenedor que se borró y se recreó).
      for (const extra of [...doc.childrenOf(parentId)]) {
        if (finalIds.has(extra)) continue;
        const extraTreeId = this.treeIds.get(extra);
        const extraNode =
          extraTreeId === undefined ? undefined : this.tree.getNodeByID(extraTreeId);
        const finalParent = extraNode && !extraNode.isDeleted() ? extraNode.parent() : undefined;
        if (finalParent) pending.set(finalParent.id, this.depth(finalParent));
        else tx.apply({ op: 'delete', id: extra });
      }
    }

    // 3. Propiedades de nodos que ya existían.
    for (const [treeId, changed] of updates) {
      const id = this.nodeIds.get(treeId);
      if (id === undefined || created.has(id) || !doc.has(id)) continue;
      // Solo cuentan los datos del nodo vigente de ese id, nunca los de una copia descartada.
      if (this.treeIds.get(id) !== treeId) continue;
      for (const [key, value] of Object.entries(changed)) {
        if (key === 'id' || key === 'type') continue;
        // Una propiedad de una versión más nueva del formato: queda en Loro, sin tocar el modelo. Si
        // se intentara aplicar, todo el lote fallaría y esta pestaña dejaría de recibir cambios.
        if (!propertySchema(doc.typeOf(id), key)) continue;
        // Una clave borrada llega como `undefined`: la propiedad opcional se quita.
        if (value === undefined && (doc.get(id) as Record<string, unknown>)[key] === undefined)
          continue;
        tx.apply({ op: 'set', id, key, value });
      }
    }
  }

  // ── Índices ──────────────────────────────────────────────────────────────────

  private isAlive(treeId: TreeID): boolean {
    const node = this.tree.getNodeByID(treeId);
    return node !== undefined && !node.isDeleted();
  }

  private depth(node: LoroTreeNode): number {
    let depth = 0;
    for (let current = node.parent(); current; current = current.parent()) depth++;
    return depth;
  }

  private indexNode(node: LoroTreeNode): void {
    const id = node.data.get('id');
    if (typeof id === 'string') this.remember(id, node.id);
  }

  private remember(id: NodeId, treeId: TreeID): void {
    this.treeIds.set(id, treeId);
    this.nodeIds.set(treeId, id);
  }

  /**
   * Id de Oblicua Canvas de un nodo vivo de Loro. Ese nodo pasa a ser el vigente de su id: puede
   * haber reaparecido (un movimiento concurrente le ganó a un borrado) después de que el
   * id apuntara a una copia que ya no existe.
   */
  private idOf(node: LoroTreeNode): NodeId {
    const id = this.nodeIds.get(node.id) ?? node.data.get('id');
    if (typeof id !== 'string')
      throw new Error(`El nodo de Loro ${node.id} no tiene id de Oblicua Canvas`);
    this.remember(id, node.id);
    return id;
  }

  private treeIdOf(id: NodeId): TreeID {
    const treeId = this.treeIds.get(id);
    if (treeId === undefined) throw new Error(`El nodo "${id}" no está en el documento Loro`);
    return treeId;
  }

  private nodeOf(id: NodeId): LoroTreeNode {
    const node = this.tree.getNodeByID(this.treeIdOf(id));
    if (!node) throw new Error(`El nodo "${id}" no está en el documento Loro`);
    return node;
  }
}
