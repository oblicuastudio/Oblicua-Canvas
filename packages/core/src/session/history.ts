import type { NodeId, Patch } from '../model/patch';

/** Un paso del historial: lo que hizo un comando y cómo revertirlo. */
export interface HistoryEntry {
  readonly commandId: string;
  /** Parches aplicados por el comando. */
  readonly forward: readonly Patch[];
  /** Parches que lo revierten, en orden. */
  readonly inverse: readonly Patch[];
  readonly selectionBefore: readonly NodeId[];
  readonly selectionAfter: readonly NodeId[];
  readonly pageBefore: NodeId;
  readonly pageAfter: NodeId;
  /** Entradas consecutivas con la misma clave, dentro de la ventana de tiempo, se fusionan. */
  readonly mergeKey: string | undefined;
  readonly time: number;
}

/**
 * Historial de deshacer y rehacer de una persona. Solo contiene sus propios cambios:
 * los remotos nunca entran.
 */
export class History {
  private readonly undoStack: HistoryEntry[] = [];
  private readonly redoStack: HistoryEntry[] = [];
  private readonly limit: number;
  private readonly mergeWindowMs: number;

  constructor(limit = 500, mergeWindowMs = 1000) {
    this.limit = limit;
    this.mergeWindowMs = mergeWindowMs;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  /** Próximo paso a deshacer (para mostrar "Deshacer: …" en la interfaz). */
  peekUndo(): HistoryEntry | undefined {
    return this.undoStack.at(-1);
  }

  peekRedo(): HistoryEntry | undefined {
    return this.redoStack.at(-1);
  }

  /** Registra un cambio nuevo: descarta lo que se podía rehacer y fusiona si corresponde. */
  record(entry: HistoryEntry): void {
    this.redoStack.length = 0;
    const last = this.undoStack.at(-1);
    if (
      last &&
      entry.mergeKey !== undefined &&
      last.mergeKey === entry.mergeKey &&
      entry.time - last.time <= this.mergeWindowMs
    ) {
      this.undoStack[this.undoStack.length - 1] = {
        ...last,
        forward: [...last.forward, ...entry.forward],
        inverse: [...entry.inverse, ...last.inverse],
        selectionAfter: entry.selectionAfter,
        pageAfter: entry.pageAfter,
        time: entry.time,
      };
      return;
    }
    this.pushUndo(entry);
  }

  takeUndo(): HistoryEntry | undefined {
    return this.undoStack.pop();
  }

  takeRedo(): HistoryEntry | undefined {
    return this.redoStack.pop();
  }

  pushUndo(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
  }

  pushRedo(entry: HistoryEntry): void {
    this.redoStack.push(entry);
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
