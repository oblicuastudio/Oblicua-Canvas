import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { Transaction } from '../model/transaction';

/** Lo que recibe un comando al ejecutarse. */
export interface CommandContext {
  readonly tx: Transaction;
  readonly doc: DocumentStore;
  /** Selección al empezar el comando. */
  readonly selection: readonly NodeId[];
  readonly currentPage: NodeId;
  /** Selección a dejar al terminar (se guarda en el historial). */
  select(ids: readonly NodeId[]): void;
  /** Página a mostrar al terminar. */
  goToPage(id: NodeId): void;
}

/**
 * Comando: la única forma de modificar el documento. Lo usan herramientas, atajos,
 * paneles, plugins y tests. El nombre visible lo traduce la interfaz a partir de `id`.
 */
export interface Command<A = void, R = void> {
  readonly id: string;
  run(ctx: CommandContext, args: A): R;
  /**
   * Si devuelve una clave, ejecuciones seguidas con la misma clave se fusionan en un solo
   * paso del historial (por ejemplo, al arrastrar un control de opacidad).
   */
  mergeKey?(args: A): string | undefined;
}

export function defineCommand<A = void, R = void>(command: Command<A, R>): Command<A, R> {
  return command;
}
