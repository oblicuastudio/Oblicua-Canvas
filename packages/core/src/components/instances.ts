import { cloneJson, type NodeProps, type SceneNodeType } from '@oblicua-canvas/format';
import type { Matrix } from '../geometry/matrix';
import { ModelError } from '../model/errors';
import type { NodeId, Patch } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { CreateInput, Transaction } from '../model/transaction';
import { propertyDefinitionsOf } from './variants';

/**
 * Componentes e instancias (H13, ADR 0030), como en Figma:
 *
 * - Una instancia es un nodo `instance` con `componentId`; sus hijos son copias reales de los
 *   del componente principal, cada una con `componentRef` (el id de su original).
 * - Cuando cambia algo dentro de un componente, sus instancias se actualizan: cada copia toma
 *   los valores de su original, salvo las propiedades que tiene en `overrides`.
 * - Cambiar a mano una propiedad de una copia (o de la raíz de la instancia) la agrega a sus
 *   `overrides`. Dentro de una instancia no se agregan, quitan ni mueven capas.
 */

/** Propiedades que nunca se copian del original. */
const NEVER_SYNCED = new Set([
  'id',
  'type',
  'componentRef',
  'overrides',
  'componentId',
  'propertyValues',
  'propertyDefinitions',
]);
/** En la raíz de la instancia, además, su lugar y su relación con el componente. */
const ROOT_ONLY = new Set(['transform', 'description']);
/** Cambios que no cuentan como overrides. */
const NOT_OVERRIDES = new Set([
  'overrides',
  'componentRef',
  'componentId',
  'propertyValues',
  'propertyRefs',
  'propertyDefinitions',
]);

/** ¿Es una copia dentro de una instancia? */
export function isInstanceCopy(node: NodeProps | undefined): boolean {
  return node !== undefined && 'componentRef' in node && Boolean(node.componentRef);
}

/** ¿Es parte de una instancia (su raíz o una copia)? Ahí no se agregan ni quitan capas. */
function instanceArea(doc: DocumentStore, id: NodeId): boolean {
  const node = doc.get(id);
  return node?.type === 'instance' || isInstanceCopy(node);
}

/** El original de una parte de una instancia: el componente, o el nodo al que apunta. */
function sourceOf(doc: DocumentStore, id: NodeId): NodeId | undefined {
  const node = doc.get(id) as {
    type?: string;
    componentRef?: string;
    componentId?: string;
    overrides?: string[];
  };
  // Una instancia anidada intercambiada sigue a su componente nuevo.
  if (node.type === 'instance' && node.overrides?.includes('componentId')) return node.componentId;
  if (node.componentRef) return node.componentRef;
  return node.type === 'instance' ? node.componentId : undefined;
}

/** ¿Le falta a esta parte de una instancia la copia de algún hijo de su original? */
function missingCopies(doc: DocumentStore, id: NodeId): boolean {
  const source = sourceOf(doc, id);
  if (source === undefined || !doc.has(source)) return false;
  const refs = new Set(
    doc
      .childrenOf(id)
      .map((child) => (doc.get(child) as { componentRef?: string } | undefined)?.componentRef),
  );
  return doc.childrenOf(source).some((child) => !refs.has(child));
}

/** La raíz de una instancia de primer nivel (no es copia de otra). */
function isInstanceRoot(node: NodeProps | undefined): boolean {
  return node?.type === 'instance' && !isInstanceCopy(node);
}

// ── Crear ──────────────────────────────────────────────────────────────────────

/**
 * Crea una instancia del componente en `parent`: una raíz `instance` con las propiedades del
 * componente y copias de todos sus hijos.
 */
export function instantiate(
  tx: Transaction,
  componentId: NodeId,
  parent: NodeId,
  index: number | undefined,
  transform: Matrix,
): NodeId {
  const doc = tx.doc;
  const component = doc.get(componentId);
  if (component?.type !== 'component') {
    throw new ModelError('invalid-operation', 'No es un componente');
  }
  const props = withoutLink(component, ['description', 'propertyDefinitions']);
  const root = tx.create(
    'instance',
    {
      ...(props as Omit<CreateInput<'instance'>, 'componentId'>),
      transform: [...transform] as [number, number, number, number, number, number],
      componentId,
    } as CreateInput<'instance'>,
    parent,
    index,
  );
  for (const [i, child] of doc.childrenOf(componentId).entries()) copyAsRef(tx, child, root, i);
  return root;
}

/** Copia un nodo (y su subárbol) como copia de instancia, apuntando a su original. */
function copyAsRef(tx: Transaction, sourceId: NodeId, parent: NodeId, index: number): NodeId {
  const doc = tx.doc;
  const source = doc.require(sourceId);
  const copy = tx.create(
    source.type as SceneNodeType,
    { ...withoutLink(source, []), componentRef: sourceId } as CreateInput<SceneNodeType>,
    parent,
    index,
  );
  for (const [i, child] of doc.childrenOf(sourceId).entries()) copyAsRef(tx, child, copy, i);
  return copy;
}

/** Las propiedades de un nodo para copiarlo: sin id, tipo ni vínculo con un componente. */
function withoutLink(node: NodeProps, extra: readonly string[]): Record<string, unknown> {
  const skip = new Set(['id', 'type', 'componentRef', 'overrides', ...extra]);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (!skip.has(key) && value !== undefined) result[key] = cloneJson(value);
  }
  return result;
}

// ── Actualizar ─────────────────────────────────────────────────────────────────

/** Actualiza una instancia de primer nivel desde su componente (si todavía existe). */
export function syncInstance(tx: Transaction, instanceId: NodeId): void {
  const doc = tx.doc;
  const instance = doc.get(instanceId);
  if (instance?.type !== 'instance') return;
  const component = doc.get(instance.componentId);
  if (component?.type !== 'component') return;
  syncNode(tx, instanceId, instance.componentId, true);
  applyPropertyValues(tx, instanceId);
}

/**
 * Aplica los valores de las propiedades de componente de una instancia (o, si no tiene, los
 * valores por defecto) a las capas vinculadas: visibilidad, texto e intercambio de instancias
 * anidadas.
 */
export function applyPropertyValues(tx: Transaction, instanceId: NodeId): void {
  const doc = tx.doc;
  const instance = doc.get(instanceId);
  if (instance?.type !== 'instance') return;
  const definitions = propertyDefinitionsOf(doc, instance.componentId);
  if (Object.keys(definitions).length === 0) return;
  const values = instance.propertyValues ?? {};
  const visit = (parent: NodeId) => {
    for (const child of [...doc.childrenOf(parent)]) {
      const node = doc.get(child) as Record<string, unknown> | undefined;
      if (!node) continue;
      const refs = node.propertyRefs as Record<string, string | undefined> | undefined;
      for (const key of ['visible', 'characters', 'componentId'] as const) {
        const name = refs?.[key];
        const definition = name ? definitions[name] : undefined;
        if (!name || !definition) continue;
        const value = values[name] ?? definition.defaultValue;
        if (key === 'visible' && typeof value === 'boolean' && node.visible !== value) {
          tx.set(child, 'visible', value);
        } else if (
          key === 'characters' &&
          typeof value === 'string' &&
          node.type === 'text' &&
          node.characters !== value
        ) {
          tx.set(child, 'characters', value);
        } else if (
          key === 'componentId' &&
          typeof value === 'string' &&
          node.type === 'instance' &&
          doc.get(value)?.type === 'component' &&
          node.componentId !== value
        ) {
          swapNested(tx, child, value);
        }
      }
      visit(child);
    }
  };
  visit(instanceId);
}

/** Intercambia una instancia anidada (copia) por otro componente, como override. */
function swapNested(tx: Transaction, id: NodeId, componentId: NodeId): void {
  const doc = tx.doc;
  const node = doc.require(id) as { componentRef?: string; overrides?: string[] };
  const original = node.componentRef ? doc.get(node.componentRef) : undefined;
  const back = original?.type === 'instance' && original.componentId === componentId;
  const current = node.overrides ?? [];
  const overrides = back
    ? current.filter((key) => key !== 'componentId')
    : [...new Set([...current, 'componentId'])];
  tx.set(id, 'componentId', componentId);
  tx.set(id, 'overrides', overrides);
  if (node.componentRef) syncNode(tx, id, node.componentRef, false);
}

/**
 * Cambia el componente de una instancia de primer nivel conservando lo que se cambió a mano
 * en las capas que se llaman igual (como Figma al cambiar de variante o intercambiar).
 */
export function swapKeepingOverrides(tx: Transaction, id: NodeId, componentId: NodeId): void {
  const doc = tx.doc;
  if (doc.get(componentId)?.type !== 'component') {
    throw new ModelError('invalid-operation', 'No es un componente');
  }
  const saved = new Map<string, Record<string, unknown>>();
  const collect = (parent: NodeId, path: string) => {
    for (const child of doc.childrenOf(parent)) {
      const node = doc.require(child) as Record<string, unknown>;
      const here = `${path}/${String(node.name)}`;
      const keys = (node.overrides as string[] | undefined) ?? [];
      if (keys.length > 0) {
        saved.set(here, Object.fromEntries(keys.map((key) => [key, cloneJson(node[key])])));
      }
      collect(child, here);
    }
  };
  collect(id, '');
  tx.set(id, 'componentId', componentId);
  for (const child of [...doc.childrenOf(id)]) tx.delete(child);
  syncInstance(tx, id);
  const restore = (parent: NodeId, path: string) => {
    for (const child of doc.childrenOf(parent)) {
      const node = doc.require(child) as Record<string, unknown>;
      const here = `${path}/${String(node.name)}`;
      const values = saved.get(here);
      if (values) {
        for (const [key, value] of Object.entries(values)) {
          if (key in node && JSON.stringify(node[key]) !== JSON.stringify(value)) {
            tx.set(child, key, value);
          }
        }
        tx.set(child, 'overrides', Object.keys(values));
      }
      restore(child, here);
    }
  };
  restore(id, '');
}

function syncNode(tx: Transaction, targetId: NodeId, sourceId: NodeId, root: boolean): void {
  const doc = tx.doc;
  const target = doc.require(targetId) as Record<string, unknown>;
  const overrides = new Set((target.overrides as string[] | undefined) ?? []);
  // Una instancia anidada intercambiada sigue a su componente nuevo, como una de primer nivel.
  if (!root && target.type === 'instance' && overrides.has('componentId')) {
    const swapped = target.componentId as string;
    if (doc.get(swapped)?.type === 'component' && swapped !== sourceId) {
      syncNode(tx, targetId, swapped, true);
      return;
    }
  }
  const source = doc.require(sourceId) as Record<string, unknown>;
  for (const [key, value] of Object.entries(source)) {
    if (NEVER_SYNCED.has(key) || overrides.has(key)) continue;
    if (root && ROOT_ONLY.has(key)) continue;
    if (value === undefined) continue;
    if (JSON.stringify(target[key]) === JSON.stringify(value)) continue;
    tx.set(targetId, key, cloneJson(value));
  }
  // Una copia de una instancia anidada sigue al componente al que apunta su original.
  if (!root && target.type === 'instance' && source.type === 'instance') {
    if (target.componentId !== source.componentId) {
      tx.set(targetId, 'componentId', source.componentId);
    }
  }

  const sourceChildren = doc.childrenOf(sourceId);
  const byRef = new Map<string, NodeId>();
  for (const child of doc.childrenOf(targetId)) {
    const ref = (doc.get(child) as { componentRef?: string } | undefined)?.componentRef;
    if (ref) byRef.set(ref, child);
  }
  // Lo que ya no está en el original sale; lo nuevo entra; el orden es el del original.
  for (const child of [...doc.childrenOf(targetId)]) {
    const ref = (doc.get(child) as { componentRef?: string } | undefined)?.componentRef;
    if (!ref || !sourceChildren.includes(ref)) tx.delete(child);
  }
  sourceChildren.forEach((sourceChild, index) => {
    const existing = byRef.get(sourceChild);
    if (existing === undefined || !doc.has(existing)) {
      copyAsRef(tx, sourceChild, targetId, index);
      return;
    }
    if (doc.typeOf(existing) !== doc.typeOf(sourceChild)) {
      tx.delete(existing);
      copyAsRef(tx, sourceChild, targetId, index);
      return;
    }
    if (doc.indexOf(existing) !== index) tx.move(existing, targetId, index);
    syncNode(tx, existing, sourceChild, false);
  });
}

// ── Reglas después de cada cambio local ────────────────────────────────────────

/**
 * Después de un comando: marca como overrides lo que el comando cambió dentro de instancias,
 * impide agregar o mover capas dentro de ellas y actualiza las instancias de los componentes
 * que cambiaron (en cadena, por si una instancia está dentro de otro componente).
 */
export function applyComponentRules(tx: Transaction, from: number): void {
  const doc = tx.doc;
  const own = tx.patches.slice(from);
  if (own.length === 0) return;

  for (const patch of own) {
    switch (patch.op) {
      case 'set': {
        if (NOT_OVERRIDES.has(patch.key) || !doc.has(patch.id)) break;
        const node = doc.require(patch.id);
        const root = isInstanceRoot(node);
        if (!root && !isInstanceCopy(node)) break;
        if (root && ROOT_ONLY.has(patch.key)) break;
        // Lo que maneja una propiedad de componente no es un cambio propio de la capa.
        const refs = ('propertyRefs' in node ? node.propertyRefs : undefined) as
          | Record<string, string | undefined>
          | undefined;
        if (refs?.[patch.key]) break;
        const current = ('overrides' in node ? node.overrides : undefined) ?? [];
        // Igual que en el original no es un cambio propio (y deja de serlo si lo era).
        const source = sourceOf(doc, patch.id);
        const original =
          source !== undefined
            ? (doc.get(source) as Record<string, unknown> | undefined)
            : undefined;
        const same =
          original !== undefined &&
          JSON.stringify(original[patch.key]) ===
            JSON.stringify((node as Record<string, unknown>)[patch.key]);
        if (same && current.includes(patch.key)) {
          tx.set(
            patch.id,
            'overrides',
            current.filter((key) => key !== patch.key),
          );
        } else if (!same && !current.includes(patch.key)) {
          tx.set(patch.id, 'overrides', [...current, patch.key]);
        }
        break;
      }
      case 'create':
        if (!isInstanceCopy(patch.node) && instanceArea(doc, patch.parent)) {
          throw new ModelError(
            'invalid-operation',
            'No se pueden agregar capas dentro de una instancia: hay que cambiar el componente',
          );
        }
        break;
      case 'move':
        if (isInstanceCopy(doc.get(patch.id)) || instanceArea(doc, patch.parent)) {
          if (!movedWithinSameParent(tx, patch)) {
            throw new ModelError(
              'invalid-operation',
              'No se pueden mover capas dentro ni fuera de una instancia',
            );
          }
        }
        break;
      case 'delete':
        break;
    }
  }

  // Tampoco se borran copias (como en Figma: se ocultan).
  for (const parent of tx.touchedParents()) {
    if (doc.has(parent) && instanceArea(doc, parent) && missingCopies(doc, parent)) {
      throw new ModelError(
        'invalid-operation',
        'No se pueden borrar capas de una instancia: se pueden ocultar',
      );
    }
  }

  let changed: readonly Patch[] = own;
  for (let round = 0; round < 8 && changed.length > 0; round++) {
    const components = componentsTouched(tx, changed);
    if (components.size === 0) break;
    const start = tx.patches.length;
    if (onlyProperties(changed)) {
      // Solo cambiaron propiedades: alcanza con copiarlas a las copias de esos nodos.
      propagateProperties(tx, changed);
    } else {
      for (const id of doc.ids()) {
        const node = doc.get(id);
        if (
          node?.type === 'instance' &&
          !isInstanceCopy(node) &&
          components.has(node.componentId)
        ) {
          syncInstance(tx, id);
        }
      }
    }
    changed = tx.patches.slice(start);
  }
}

/** Propiedades que obligan a rehacer la instancia entera (vínculos, propiedades, variante). */
const STRUCTURAL_KEYS = new Set(['propertyRefs', 'propertyDefinitions', 'componentId']);

function onlyProperties(patches: readonly Patch[]): boolean {
  return patches.every((patch) => patch.op === 'set' && !STRUCTURAL_KEYS.has(patch.key));
}

/**
 * Camino rápido de la propagación: cada propiedad cambiada en un nodo de un componente pasa
 * a sus copias (y, si es la raíz, a sus instancias), salvo donde hay un override o la maneja
 * una propiedad de componente. Con 500 instancias, de recorrer 10.000 nodos a tocar 500.
 */
function propagateProperties(tx: Transaction, patches: readonly Patch[]): void {
  const doc = tx.doc;
  const copies = new Map<string, NodeId[]>();
  const instances = new Map<string, NodeId[]>();
  for (const id of doc.ids()) {
    const node = doc.get(id) as { type?: string; componentRef?: string; componentId?: string };
    if (node.componentRef) {
      const list = copies.get(node.componentRef) ?? [];
      list.push(id);
      copies.set(node.componentRef, list);
    } else if (node.type === 'instance' && node.componentId) {
      const list = instances.get(node.componentId) ?? [];
      list.push(id);
      instances.set(node.componentId, list);
    }
  }
  const done = new Set<string>();
  for (const patch of patches) {
    if (patch.op !== 'set' || NEVER_SYNCED.has(patch.key) || !doc.has(patch.id)) continue;
    const key = patch.key;
    if (done.has(`${patch.id}|${key}`)) continue;
    done.add(`${patch.id}|${key}`);
    const value = (doc.require(patch.id) as Record<string, unknown>)[key];
    const targets = [
      ...(copies.get(patch.id) ?? []),
      ...(ROOT_ONLY.has(key) ? [] : (instances.get(patch.id) ?? [])),
    ];
    const serialized = JSON.stringify(value);
    for (const target of targets) {
      const node = doc.get(target) as Record<string, unknown> | undefined;
      if (!node) continue;
      if (((node.overrides as string[] | undefined) ?? []).includes(key)) continue;
      if ((node.propertyRefs as Record<string, string | undefined> | undefined)?.[key]) continue;
      if (JSON.stringify(node[key]) === serialized) continue;
      tx.set(target, key, value === undefined ? undefined : cloneJson(value));
    }
  }
}

/** Reordenar copias dentro de la misma instancia es parte de actualizarla. */
function movedWithinSameParent(tx: Transaction, patch: Extract<Patch, { op: 'move' }>): boolean {
  return tx.doc.parentOf(patch.id) === patch.parent && isInstanceCopy(tx.doc.get(patch.id));
}

/** Componentes que contienen (o son) algún nodo tocado por los parches. */
function componentsTouched(tx: Transaction, patches: readonly Patch[]): Set<NodeId> {
  const doc = tx.doc;
  const result = new Set<NodeId>();
  const climb = (start: NodeId | undefined) => {
    for (let current = start; current !== undefined; current = doc.parentOf(current)) {
      if (!doc.has(current)) continue;
      if (doc.typeOf(current) === 'component') result.add(current);
    }
  };
  for (const patch of patches) {
    switch (patch.op) {
      case 'create':
        climb(patch.parent);
        break;
      case 'set':
        climb(patch.id);
        break;
      case 'move':
        climb(patch.id);
        climb(patch.parent);
        break;
      case 'delete':
        break;
    }
  }
  // Un borrado deja de estar en el documento: se revisan los padres que tocó el cambio.
  for (const parent of tx.touchedParents()) climb(parent);
  return result;
}
