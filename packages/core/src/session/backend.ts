import type { NodeId, Patch } from '../model/patch';
import type { Transaction } from '../model/transaction';

export type ChangeOrigin = 'local' | 'undo' | 'redo' | 'remote';

/** Cambio aplicado al documento, tal como lo ven la interfaz, el render y la sincronización. */
export interface ChangeEvent {
  readonly origin: ChangeOrigin;
  readonly commandId: string | undefined;
  readonly patches: readonly Patch[];
  /**
   * `true` mientras dura un gesto (arrastrar, redimensionar): el cambio todavía puede
   * revertirse. Al terminar el gesto llega un evento con `transient: false`.
   */
  readonly transient: boolean;
  readonly version: number;
}

/**
 * Cambio remoto: aplica parches dentro de una transacción que ya ve el estado actual del
 * documento. Así la sincronización puede calcular cada parche a partir de lo ya aplicado.
 * Si lanza, la transacción completa se revierte.
 */
export type RemoteChange = (tx: Transaction) => void;

/**
 * Puerto hacia la capa de sincronización (CRDT). `core` no conoce Loro: `@oblicua-canvas/sync`
 * implementa esta interfaz.
 */
export interface DocBackend {
  /** Recibe cada cambio local ya aplicado, incluidos deshacer, rehacer y los pasos de un gesto. */
  pushLocal(event: ChangeEvent): void;
  /** Avisa los cambios remotos. Devuelve una función para cancelar la suscripción. */
  subscribe(onRemote: (change: RemoteChange) => void): () => void;
}

export type SelectionListener = (selection: readonly NodeId[], page: NodeId) => void;
export type ChangeListener = (event: ChangeEvent) => void;
