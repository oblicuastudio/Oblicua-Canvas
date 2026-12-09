import { jsonEqual } from '@oblicua-canvas/format';
import { ModelError } from './errors';
import type { NodeId, Patch } from './patch';
import type { Transaction } from './transaction';

const propertyKey = (id: NodeId, key: string) => `${id}\u0000${key}`;

/**
 * Aplica parches de deshacer o rehacer sin pisar trabajo ajeno.
 *
 * `expected` son los parches que dejaron el documento en el estado que estos parches
 * revierten. Un parche se omite si el documento ya no está como lo dejamos:
 * - `set`: si otra persona cambió esa propiedad después.
 * - `move`: si otra persona movió el nodo a otro padre.
 * - `create` / `delete` / `move`: si el nodo o su padre ya no existen, o si ya existe.
 * Las expectativas se actualizan a medida que se aplica, para soportar entradas fusionadas.
 */
export function applyTolerant(
  tx: Transaction,
  patches: readonly Patch[],
  expected: readonly Patch[],
): void {
  const expectedValues = new Map<string, unknown>();
  const expectedParents = new Map<NodeId, NodeId>();
  for (const patch of expected) {
    if (patch.op === 'set') expectedValues.set(propertyKey(patch.id, patch.key), patch.value);
    if (patch.op === 'move') expectedParents.set(patch.id, patch.parent);
    if (patch.op === 'create') expectedParents.set(patch.node.id, patch.parent);
  }

  const doc = tx.doc;
  for (const original of patches) {
    let patch = original;
    switch (patch.op) {
      case 'set': {
        const node = doc.get(patch.id) as Readonly<Record<string, unknown>> | undefined;
        if (!node) continue;
        const key = propertyKey(patch.id, patch.key);
        if (expectedValues.has(key) && !jsonEqual(node[patch.key], expectedValues.get(key)))
          continue;
        expectedValues.set(key, patch.value);
        break;
      }
      case 'delete':
        if (!doc.has(patch.id)) continue;
        break;
      case 'create': {
        if (doc.has(patch.node.id) || !doc.has(patch.parent)) continue;
        const max = doc.childrenOf(patch.parent).length;
        patch = { ...patch, index: Math.min(patch.index, max) };
        break;
      }
      case 'move': {
        if (!doc.has(patch.id) || !doc.has(patch.parent)) continue;
        const parentNow = doc.parentOf(patch.id);
        const parentExpected = expectedParents.get(patch.id);
        if (parentExpected !== undefined && parentNow !== parentExpected) continue;
        const max = doc.childrenOf(patch.parent).length - (parentNow === patch.parent ? 1 : 0);
        patch = { ...patch, index: Math.min(patch.index, max) };
        expectedParents.set(patch.id, patch.parent);
        break;
      }
    }
    try {
      tx.apply(patch);
    } catch (error) {
      // Choca con otro cambio (por ejemplo, el destino ya no acepta el nodo): se omite.
      if (!(error instanceof ModelError)) throw error;
    }
  }
}
