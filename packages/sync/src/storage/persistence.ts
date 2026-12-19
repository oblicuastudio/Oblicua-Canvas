import type { LoroDoc, VersionVector } from 'loro-crdt';
import type { DocumentRepository } from './repository';
import { browserRescue, clearRescue, type RescueStorage, readRescue, writeRescue } from './rescue';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error';

export interface PersistenceOptions {
  /** Espera desde el último cambio antes de guardar (agrupa ráfagas, como un arrastre). */
  debounceMs?: number;
  /** Cada cuántos cambios guardados se compacta en un snapshot. */
  compactEvery?: number;
  /** Nombre del documento para la lista de recientes. */
  getName?: () => string;
  /** Dónde anotar lo pendiente al cerrar la pestaña (`localStorage` por defecto). */
  rescue?: RescueStorage;
}

/**
 * Autoguardado de un documento Loro en IndexedDB. Guarda todo lo que cambió desde el último
 * guardado (propio o importado de otra pestaña), así nada depende de que otra pestaña siga
 * abierta. Los guardados se hacen de a uno, en orden.
 */
export class LocalPersistence {
  private readonly repository: DocumentRepository;
  private readonly docId: string;
  private readonly doc: LoroDoc;
  private readonly debounceMs: number;
  private readonly compactEvery: number;
  private readonly getName: () => string;
  private readonly rescue: RescueStorage | undefined;
  private saved: VersionVector;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private chain: Promise<void> = Promise.resolve();
  private currentStatus: SaveStatus = 'saved';
  private readonly listeners = new Set<(status: SaveStatus) => void>();
  private readonly unsubscribe: () => void;

  constructor(
    repository: DocumentRepository,
    docId: string,
    doc: LoroDoc,
    options: PersistenceOptions = {},
  ) {
    this.repository = repository;
    this.docId = docId;
    this.doc = doc;
    this.debounceMs = options.debounceMs ?? 250;
    this.compactEvery = options.compactEvery ?? 50;
    this.getName = options.getName ?? (() => '');
    this.rescue = options.rescue ?? browserRescue();
    this.saved = doc.oplogVersion();
    this.unsubscribe = doc.subscribe(() => this.schedule());
  }

  get status(): SaveStatus {
    return this.currentStatus;
  }

  onStatusChange(listener: (status: SaveStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Guarda ya lo pendiente y espera a que termine (por ejemplo, antes de cerrar). */
  flush(): Promise<void> {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.chain = this.chain.then(() => this.save());
    return this.chain;
  }

  /**
   * Para cuando la página se va: anota lo pendiente en el momento, sin esperar a IndexedDB, y
   * además intenta guardarlo como siempre.
   */
  saveBeforeLeaving(): void {
    if (this.rescue && this.doc.oplogVersion().compare(this.saved) !== 0) {
      writeRescue(this.rescue, this.docId, this.doc.export({ mode: 'update', from: this.saved }));
    }
    void this.flush();
  }

  /** Suma lo que quedó anotado la última vez y lo guarda. */
  async recover(): Promise<void> {
    const update = this.rescue && readRescue(this.rescue, this.docId);
    if (!this.rescue || !update) return;
    try {
      // Repetir cambios que ya estaban no hace nada.
      this.doc.import(update);
    } catch (error) {
      console.error('Oblicua Canvas: no se pudo recuperar lo último de este documento', error);
    }
    await this.flush();
    if (this.currentStatus !== 'error') clearRescue(this.rescue, this.docId);
  }

  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.unsubscribe();
    this.listeners.clear();
  }

  private schedule(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.setStatus('pending');
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, this.debounceMs);
  }

  private async save(): Promise<void> {
    const version = this.doc.oplogVersion();
    if (version.compare(this.saved) === 0) {
      if (this.timer === undefined) this.setStatus('saved');
      return;
    }
    this.setStatus('saving');
    try {
      const update = this.doc.export({ mode: 'update', from: this.saved });
      const pending = await this.repository.appendUpdate(this.docId, update, this.getName());
      this.saved = version;
      if (pending >= this.compactEvery) {
        await this.repository.compact(this.docId, this.doc, this.getName());
        this.saved = this.doc.oplogVersion();
      }
      if (this.timer === undefined) this.setStatus('saved');
    } catch (error) {
      this.setStatus('error');
      console.error('Oblicua Canvas: no se pudo guardar el documento en este dispositivo', error);
    }
  }

  private setStatus(status: SaveStatus): void {
    if (status === this.currentStatus) return;
    this.currentStatus = status;
    for (const listener of this.listeners) listener(status);
  }
}
