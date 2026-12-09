import type { NodeProps } from '@oblicua-canvas/format';

export type NodeId = string;

/**
 * Parche: la unidad mínima de cambio del documento. Es el idioma común entre el modelo,
 * el historial y la sincronización.
 *
 * - `create` agrega un nodo (sin hijos) en `parent`, en la posición `index`.
 * - `delete` elimina un nodo con todo su subárbol.
 * - `set` reemplaza el valor completo de una propiedad de primer nivel.
 * - `move` cambia de padre o de posición; `index` es la posición final, contada después de
 *   quitar el nodo de su lugar actual.
 *
 * El orden de los hijos es el de pintado: el primero queda abajo y el último arriba.
 * Los parches son inmutables y comparten valores con el documento: no se modifican.
 */
export type Patch =
  | {
      readonly op: 'create';
      readonly node: NodeProps;
      readonly parent: NodeId;
      readonly index: number;
    }
  | { readonly op: 'delete'; readonly id: NodeId }
  | { readonly op: 'set'; readonly id: NodeId; readonly key: string; readonly value: unknown }
  | { readonly op: 'move'; readonly id: NodeId; readonly parent: NodeId; readonly index: number };
