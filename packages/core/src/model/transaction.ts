import type { NodeInputOf, NodeProps, NodeType } from '@oblicua-canvas/format';
import { parseNodeProps } from '@oblicua-canvas/format';
import { ModelError } from './errors';
import type { NodeId, Patch } from './patch';
import type { DocumentStore } from './store';
import { applyTolerant } from './tolerant';

/** Tipos que se pueden crear con una transacción (todo menos el documento). */
export type CreatableType = Exclude<NodeType, 'document'>;

/** Datos para crear un nodo: el id es opcional (si falta, se genera). */
export type CreateInput<T extends CreatableType> = Omit<NodeInputOf<T>, 'id'> & { id?: NodeId };

/**
 * Agrupa cambios que se aplican juntos. Cada cambio se aplica enseguida (las lecturas
 * posteriores ya lo ven) y se registra junto con su inverso, para poder revertir todo.
 */
export class Transaction {
  private readonly applied: Patch[] = [];
  private readonly inverses: (readonly Patch[])[] = [];
  readonly doc: DocumentStore;
  private readonly nextId: () => NodeId;

  constructor(doc: DocumentStore, nextId: () => NodeId) {
    this.doc = doc;
    this.nextId = nextId;
  }

  /** Un id nuevo (para variables, estilos y modos, que no son nodos). */
  newId(): string {
    return this.nextId();
  }

  /** Aplica un parche. Devuelve `false` si no cambió nada. */
  apply(patch: Patch): boolean {
    const result = this.doc.apply(patch);
    if (!result) return false;
    this.applied.push(result.applied);
    this.inverses.push(result.inverse);
    return true;
  }

  /** Crea un nodo con valores por defecto para lo que falte. Por defecto lo agrega arriba de todo. */
  create<T extends CreatableType>(
    type: T,
    input: CreateInput<T>,
    parent: NodeId,
    index: number = this.doc.childrenOf(parent).length,
  ): NodeId {
    const id = input.id ?? this.nextId();
    let node: NodeProps;
    try {
      node = parseNodeProps(type, { ...input, id } as NodeInputOf<T>) as unknown as NodeProps;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ModelError('invalid-property', `No se puede crear el nodo "${type}": ${detail}`);
    }
    this.apply({ op: 'create', node, parent, index });
    return id;
  }

  set(id: NodeId, key: string, value: unknown): void {
    this.apply({ op: 'set', id, key, value });
  }

  update(id: NodeId, props: Readonly<Record<string, unknown>>): void {
    for (const [key, value] of Object.entries(props)) this.set(id, key, value);
  }

  /** Mueve un nodo. Sin `index`, lo deja arriba de todo en el nuevo padre. */
  move(id: NodeId, parent: NodeId, index?: number): void {
    const end = this.doc.childrenOf(parent).length - (this.doc.parentOf(id) === parent ? 1 : 0);
    this.apply({ op: 'move', id, parent, index: index ?? end });
  }

  delete(id: NodeId): void {
    this.apply({ op: 'delete', id });
  }

  get isEmpty(): boolean {
    return this.applied.length === 0;
  }

  /** Cambios aplicados, en orden. */
  get patches(): readonly Patch[] {
    return this.applied;
  }

  /** Parches que revierten toda la transacción, en el orden en que hay que aplicarlos. */
  get inversePatches(): Patch[] {
    const result: Patch[] = [];
    for (let i = this.inverses.length - 1; i >= 0; i--) result.push(...(this.inverses[i] ?? []));
    return result;
  }

  /**
   * Contenedores que pueden haber quedado vacíos: los padres de lo creado, movido o
   * eliminado, y los nodos creados (un deshacer puede recrear un grupo sin poder
   * devolverle sus hijos, si otra persona ya los movió).
   */
  touchedParents(): Set<NodeId> {
    const parents = new Set<NodeId>();
    this.applied.forEach((patch, i) => {
      const inverse = this.inverses[i]?.[0];
      if (patch.op === 'create') parents.add(patch.node.id);
      if (patch.op === 'create' || patch.op === 'move') parents.add(patch.parent);
      if (inverse && (inverse.op === 'create' || inverse.op === 'move'))
        parents.add(inverse.parent);
    });
    return parents;
  }

  /**
   * Revierte todo lo aplicado y devuelve los parches que se usaron para revertir.
   * Es tolerante: si mientras tanto llegaron cambios remotos, no los pisa.
   */
  rollback(): Patch[] {
    const undo = new Transaction(this.doc, this.nextId);
    applyTolerant(undo, this.inversePatches, this.applied);
    this.applied.length = 0;
    this.inverses.length = 0;
    return [...undo.patches];
  }
}
