import { FORMAT_VERSION, isGroupLike, type NodePropsOf, OblicuaFile } from '@oblicua-canvas/format';
import { fitConnectors } from '../commands/connectors';
import { fitShapesWithText } from '../commands/shapes-with-text';
import { followStamps } from '../commands/stamps';
import { fitStickies } from '../commands/stickies';
import { applyComponentRules } from '../components/instances';
import { applyTokenRules } from '../components/tokens';
import { type Rect, unionRects } from '../geometry/rect';
import { createId } from '../ids';
import { applyLayout, applyLayoutEverywhere, type LayoutEngine } from '../layout/layout';
import { ModelError } from '../model/errors';
import type { NodeId, Patch } from '../model/patch';
import { DocumentStore } from '../model/store';
import { applyTolerant } from '../model/tolerant';
import { Transaction } from '../model/transaction';
import type {
  ChangeEvent,
  ChangeListener,
  ChangeOrigin,
  DocBackend,
  RemoteChange,
  SelectionListener,
} from './backend';
import type { Command, CommandContext } from './command';
import { History, type HistoryEntry } from './history';
import { fitAllTexts, fitTexts, type TextMeasurer } from './text';

export interface SessionOptions {
  /** Generador de ids (por defecto, aleatorio seguro). Los tests usan uno secuencial. */
  idGenerator?: () => NodeId;
  backend?: DocBackend;
  historyLimit?: number;
  /** Ventana para fusionar pasos con la misma `mergeKey`. */
  mergeWindowMs?: number;
  now?: () => number;
  /** Mide los textos automáticos (ver `setTextMeasurer`). */
  textMeasurer?: TextMeasurer;
}

export interface NewDocumentOptions extends SessionOptions {
  documentName?: string;
  pageName?: string;
}

/** Un gesto (arrastrar, redimensionar): se rehace en cada paso y queda como un solo deshacer. */
export interface Gesture<A> {
  readonly active: boolean;
  /** Revierte el paso anterior y vuelve a ejecutar el comando con estos argumentos. */
  update(args: A): void;
  /** Termina el gesto y lo registra en el historial. */
  commit(): void;
  /** Termina el gesto dejando el documento como estaba antes. */
  cancel(): void;
}

interface RunResult<R> {
  tx: Transaction;
  result: R;
  selection: readonly NodeId[];
  page: NodeId;
}

const REPAIR_COMMAND = 'model.repair';
const REFLOW_COMMAND = 'model.reflow';

/**
 * Sesión de edición de un documento: ejecuta comandos, guarda el historial de esta
 * persona, mantiene la selección y conecta con la sincronización.
 */
export class Session {
  readonly doc: DocumentStore;
  readonly history: History;
  private selected: readonly NodeId[] = [];
  private page: NodeId;
  private gestureInProgress = false;
  private readOnlyMode = false;
  private readonly changeListeners = new Set<ChangeListener>();
  private readonly selectionListeners = new Set<SelectionListener>();
  private readonly nextId: () => NodeId;
  private readonly now: () => number;
  private readonly backend: DocBackend | undefined;
  private measurer: TextMeasurer | undefined;
  private layoutEngine: LayoutEngine | undefined;
  private mergeScope: string | undefined;
  private readonly unsubscribe: (() => void) | undefined;

  /** Documento nuevo con una página vacía. */
  static create(options: NewDocumentOptions = {}): Session {
    const nextId = options.idGenerator ?? createId;
    const file = OblicuaFile.parse({
      formatVersion: FORMAT_VERSION,
      document: {
        id: nextId(),
        type: 'document',
        name: options.documentName ?? '',
        children: [{ id: nextId(), type: 'page', name: options.pageName ?? '' }],
      },
    });
    return new Session(DocumentStore.fromFile(file), { ...options, idGenerator: nextId });
  }

  /** Abre un archivo ya validado (por ejemplo, con `parseOblicua`). */
  static fromFile(file: OblicuaFile, options: SessionOptions = {}): Session {
    return new Session(DocumentStore.fromFile(file), options);
  }

  private constructor(doc: DocumentStore, options: SessionOptions) {
    this.doc = doc;
    this.history = new History(options.historyLimit, options.mergeWindowMs);
    this.nextId = options.idGenerator ?? createId;
    this.now = options.now ?? Date.now;
    const firstPage = doc.pages()[0];
    if (firstPage === undefined) {
      throw new ModelError('last-page', 'El documento tiene que tener al menos una página');
    }
    this.page = firstPage;
    this.backend = options.backend;
    this.measurer = options.textMeasurer;
    this.unsubscribe = options.backend?.subscribe((change) => this.applyRemoteChange(change));
  }

  // ── Lectura ──────────────────────────────────────────────────────────────────

  get selection(): readonly NodeId[] {
    return this.selected;
  }

  get currentPage(): NodeId {
    return this.page;
  }

  get gestureActive(): boolean {
    return this.gestureInProgress;
  }

  /** Solo lectura (un enlace para ver, H19): los cambios propios no se aplican. */
  get readOnly(): boolean {
    return this.readOnlyMode;
  }

  /**
   * Pasa la sesión a solo lectura, o la saca. En solo lectura los comandos y los gestos se
   * ejecutan y se revierten enseguida (devuelven su resultado, pero el documento no cambia ni
   * se emite nada), y deshacer y rehacer no hacen nada. Los cambios ajenos siguen entrando.
   */
  setReadOnly(readOnly: boolean): void {
    this.readOnlyMode = readOnly;
  }

  /** Caja que envuelve toda la selección, en coordenadas de la página. */
  selectionBounds(): Rect | undefined {
    const boxes = this.selected
      .map((id) => this.doc.worldBounds(id))
      .filter((box): box is Rect => box !== undefined);
    return unionRects(boxes);
  }

  toFile(generator?: string): OblicuaFile {
    return this.doc.toFile(generator);
  }

  /**
   * Conecta el motor que mide los textos (llega después de abrir el documento, cuando
   * termina de cargar el render). Sin él, los textos automáticos conservan su tamaño.
   */
  setTextMeasurer(measurer: TextMeasurer | undefined): void {
    this.measurer = measurer;
  }

  /**
   * Conecta el motor de auto-layout (Taffy, desde `@oblicua-canvas/layout`). Sin él, los marcos con
   * auto-layout conservan lo que tienen guardado.
   */
  setLayoutEngine(engine: LayoutEngine | undefined): void {
    this.layoutEngine = engine;
  }

  /**
   * Vuelve a medir los textos automáticos y a acomodar el auto-layout de todo el documento,
   * con los motores conectados. El editor lo llama al abrir un documento: lo guardado puede
   * estar viejo (se editó sin los motores, o con fuentes que todavía no habían cargado). Como
   * en Figma, no entra en el historial. `measureText` deja afuera textos (por ejemplo, los de
   * una fuente que no se consiguió: se respeta su tamaño guardado). Devuelve `true` si cambió.
   */
  reflow(options: { measureText?: (node: NodePropsOf<'text'>) => boolean } = {}): boolean {
    if (this.gestureInProgress || this.readOnlyMode) return false;
    if (!this.measurer && !this.layoutEngine) return false;
    const tx = new Transaction(this.doc, this.nextId);
    try {
      if (this.measurer) fitAllTexts(tx, this.measurer, options.measureText);
      fitStickies(tx, true);
      fitShapesWithText(tx, true);
      if (this.layoutEngine) {
        const start = tx.patches.length;
        applyLayoutEverywhere(tx, this.layoutEngine);
        this.refitTexts(tx, this.layoutEngine, start);
      }
      fitConnectors(tx, true);
    } catch (error) {
      tx.rollback();
      throw error;
    }
    if (tx.isEmpty) return false;
    this.emitChange('local', REFLOW_COMMAND, tx.patches, false);
    return true;
  }

  // ── Selección (no forma parte del historial) ─────────────────────────────────

  select(ids: readonly NodeId[]): void {
    this.setSelection(ids, this.page);
  }

  selectAll(): void {
    this.setSelection(this.doc.childrenOf(this.page), this.page);
  }

  clearSelection(): void {
    this.setSelection([], this.page);
  }

  setCurrentPage(page: NodeId): void {
    if (!this.isPage(page)) throw new ModelError('not-found', `No existe la página "${page}"`);
    this.setSelection(page === this.page ? this.selected : [], page);
  }

  // ── Cambios ──────────────────────────────────────────────────────────────────

  /** Ejecuta un comando como un paso del historial. Si falla, el documento queda igual. */
  execute<A, R>(command: Command<A, R>, args: A): R {
    this.assertIdle();
    const selectionBefore = this.selected;
    const pageBefore = this.page;
    const run = this.run(command, args, selectionBefore, pageBefore);
    if (!run.tx.isEmpty) {
      this.history.record(
        this.entry(command, args, run, { selection: selectionBefore, page: pageBefore }),
      );
      this.emitChange('local', command.id, run.tx.patches, false);
    }
    this.setSelection(run.selection, run.page);
    return run.result;
  }

  /** Empieza un gesto. Mientras dura no se pueden ejecutar otros comandos ni deshacer. */
  beginGesture<A>(command: Command<A, unknown>): Gesture<A> {
    this.assertIdle();
    this.gestureInProgress = true;
    const before = { selection: this.selected, page: this.page };
    let current: RunResult<unknown> | undefined;
    let lastArgs: A | undefined;
    let active = true;

    const end = () => {
      active = false;
      this.gestureInProgress = false;
    };

    return {
      get active() {
        return active;
      },
      update: (args: A) => {
        if (!active) throw new ModelError('invalid-operation', 'El gesto ya terminó');
        const undone = current ? current.tx.rollback() : [];
        current = undefined;
        try {
          current = this.run(command, args, before.selection, before.page);
          lastArgs = args;
        } finally {
          this.emitChange('local', command.id, [...undone, ...(current?.tx.patches ?? [])], true);
          this.setSelection(current?.selection ?? before.selection, current?.page ?? before.page);
        }
      },
      commit: () => {
        if (!active) return;
        end();
        if (current && !current.tx.isEmpty && lastArgs !== undefined) {
          this.history.record(this.entry(command, lastArgs, current, before));
        }
        this.emitChange('local', command.id, [], false);
      },
      cancel: () => {
        if (!active) return;
        end();
        const undone = current ? current.tx.rollback() : [];
        this.emitChange('local', command.id, undone, false);
        this.setSelection(before.selection, before.page);
      },
    };
  }

  /**
   * Mientras hay un alcance, los pasos seguidos se fusionan en uno solo del historial (por
   * ejemplo, al arrastrar un campo numérico: cada cambio es un comando, el deshacer es uno).
   * `undefined` lo termina.
   */
  setMergeScope(key: string | undefined): void {
    this.mergeScope = key;
  }

  /** Deshace el último paso propio. Devuelve `false` si no había nada para deshacer. */
  undo(): boolean {
    return this.replay('undo');
  }

  redo(): boolean {
    return this.replay('redo');
  }

  /** Aplica parches que vienen de otra persona. Ver `applyRemoteChange`. */
  applyRemote(patches: readonly Patch[]): void {
    this.applyRemoteChange((tx) => {
      for (const patch of patches) tx.apply(patch);
    });
  }

  /**
   * Aplica un cambio que viene de otra persona (vía sincronización). No entra en el
   * historial propio. Si el resultado rompe una regla que solo puede romperse por
   * concurrencia (un grupo vacío, ninguna página), se repara con un cambio local.
   */
  applyRemoteChange(change: RemoteChange): void {
    const tx = new Transaction(this.doc, this.nextId);
    try {
      change(tx);
    } catch (error) {
      tx.rollback();
      throw error;
    }
    if (!tx.isEmpty) this.emitChange('remote', undefined, tx.patches, false);

    const repair = new Transaction(this.doc, this.nextId);
    this.removeEmptyGroups(repair, tx.touchedParents());
    if (this.doc.pages().length === 0) repair.create('page', { name: '' }, this.doc.rootId);
    if (!repair.isEmpty) this.emitChange('local', REPAIR_COMMAND, repair.patches, false);

    this.setSelection(this.selected, this.page);
  }

  onChange(listener: ChangeListener): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  onSelectionChange(listener: SelectionListener): () => void {
    this.selectionListeners.add(listener);
    return () => this.selectionListeners.delete(listener);
  }

  dispose(): void {
    this.unsubscribe?.();
    this.changeListeners.clear();
    this.selectionListeners.clear();
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private run<A, R>(
    command: Command<A, R>,
    args: A,
    selection: readonly NodeId[],
    page: NodeId,
  ): RunResult<R> {
    const tx = new Transaction(this.doc, this.nextId);
    let selectionAfter = selection;
    let pageAfter = page;
    const ctx: CommandContext = {
      tx,
      doc: this.doc,
      selection,
      currentPage: page,
      select: (ids) => {
        selectionAfter = [...ids];
      },
      goToPage: (id) => {
        pageAfter = id;
      },
    };
    try {
      const result = command.run(ctx, args);
      const ownEnd = tx.patches.length;
      // Overrides, reglas de las instancias y actualización desde sus componentes.
      applyComponentRules(tx, 0);
      // Estilos y variables: desvincular lo cambiado a mano y volver a resolver.
      applyTokenRules(tx, ownEnd);
      // Notas y formas con texto: los anchos antes de medir los textos, las alturas después.
      fitStickies(tx);
      fitShapesWithText(tx);
      if (this.measurer) fitTexts(tx, this.measurer);
      fitStickies(tx);
      fitShapesWithText(tx);
      // Auto-layout después de medir textos: un hijo que se ajusta usa su tamaño medido.
      if (this.layoutEngine) {
        const start = tx.patches.length;
        applyLayout(tx, this.layoutEngine);
        this.refitTexts(tx, this.layoutEngine, start);
      }
      // Conectores y sellos al final: siguen a los objetos ya acomodados.
      fitConnectors(tx);
      followStamps(tx);
      this.finalize(tx);
      // Solo lectura: el comando corre para dar su resultado, pero no deja cambios.
      if (this.readOnlyMode) tx.rollback();
      return { tx, result, selection: selectionAfter, page: pageAfter };
    } catch (error) {
      tx.rollback();
      throw error;
    }
  }

  /**
   * Un texto que llena el ancho cambia de alto con el ancho que le dio el auto-layout: se vuelve
   * a medir y se acomoda de nuevo con ese alto. Los anchos ya no cambian: alcanza con una vez.
   */
  private refitTexts(tx: Transaction, engine: LayoutEngine, from: number): void {
    if (!this.measurer) return;
    const measured = tx.patches.length;
    fitTexts(tx, this.measurer, from);
    if (tx.patches.length > measured) applyLayout(tx, engine, measured);
  }

  /** Reglas que se aplican al terminar cada cambio local. */
  private finalize(tx: Transaction): void {
    this.removeEmptyGroups(tx, tx.touchedParents());
    if (this.doc.pages().length === 0) {
      throw new ModelError('last-page', 'El documento tiene que tener al menos una página');
    }
  }

  /** Los grupos nunca quedan vacíos: si se vacían, se eliminan (y se revisa su padre). */
  private removeEmptyGroups(tx: Transaction, candidates: Set<NodeId>): void {
    let pending = candidates;
    while (pending.size > 0) {
      const next = new Set<NodeId>();
      for (const id of pending) {
        if (!this.doc.has(id) || !isGroupLike(this.doc.typeOf(id))) continue;
        if (this.doc.childrenOf(id).length > 0) continue;
        const parent = this.doc.parentOf(id);
        tx.delete(id);
        if (parent !== undefined) next.add(parent);
      }
      pending = next;
    }
  }

  private replay(direction: 'undo' | 'redo'): boolean {
    this.assertIdle();
    if (this.readOnlyMode) return false;
    const entry = direction === 'undo' ? this.history.takeUndo() : this.history.takeRedo();
    if (!entry) return false;

    const tx = new Transaction(this.doc, this.nextId);
    try {
      applyTolerant(tx, entry.inverse, entry.forward);
      this.finalize(tx);
    } catch (error) {
      tx.rollback();
      if (error instanceof ModelError) return false;
      throw error;
    }

    if (!tx.isEmpty) {
      const reverse: HistoryEntry = {
        ...entry,
        forward: tx.patches,
        inverse: tx.inversePatches,
        mergeKey: undefined,
      };
      if (direction === 'undo') this.history.pushRedo(reverse);
      else this.history.pushUndo(reverse);
      this.emitChange(direction, entry.commandId, tx.patches, false);
    }
    if (direction === 'undo') this.setSelection(entry.selectionBefore, entry.pageBefore);
    else this.setSelection(entry.selectionAfter, entry.pageAfter);
    return true;
  }

  private entry<A>(
    command: Command<A, unknown>,
    args: A,
    run: RunResult<unknown>,
    before: { selection: readonly NodeId[]; page: NodeId },
  ): HistoryEntry {
    return {
      commandId: command.id,
      forward: run.tx.patches,
      inverse: run.tx.inversePatches,
      selectionBefore: before.selection,
      selectionAfter: run.selection,
      pageBefore: before.page,
      pageAfter: run.page,
      mergeKey: command.mergeKey?.(args) ?? this.mergeScope,
      time: this.now(),
    };
  }

  private emitChange(
    origin: ChangeOrigin,
    commandId: string | undefined,
    patches: readonly Patch[],
    transient: boolean,
  ): void {
    const event: ChangeEvent = { origin, commandId, patches, transient, version: this.doc.version };
    if (origin !== 'remote') this.backend?.pushLocal(event);
    for (const listener of this.changeListeners) listener(event);
  }

  private isPage(id: NodeId): boolean {
    return this.doc.has(id) && this.doc.parentOf(id) === this.doc.rootId;
  }

  /**
   * Fija selección y página. La selección se normaliza: solo nodos que existen en esa
   * página, sin repetidos y sin un nodo junto con alguno de sus ancestros.
   */
  private setSelection(ids: readonly NodeId[], page: NodeId): void {
    let nextPage = page;
    if (!this.isPage(nextPage)) nextPage = this.isPage(this.page) ? this.page : this.firstPage();

    const unique = [...new Set(ids)].filter(
      (id) => id !== nextPage && this.doc.has(id) && this.doc.pageOf(id) === nextPage,
    );
    const chosen = new Set(unique);
    const normalized = unique.filter((id) => !this.doc.ancestors(id).some((a) => chosen.has(a)));

    if (nextPage === this.page && sameIds(normalized, this.selected)) return;
    this.page = nextPage;
    this.selected = normalized;
    for (const listener of this.selectionListeners) listener(normalized, nextPage);
  }

  private firstPage(): NodeId {
    const first = this.doc.pages()[0];
    if (first === undefined) throw new ModelError('last-page', 'El documento no tiene páginas');
    return first;
  }

  private assertIdle(): void {
    if (this.gestureInProgress) {
      throw new ModelError(
        'gesture-active',
        'Hay un gesto en curso: termínalo o cancélalo primero',
      );
    }
  }
}

function sameIds(a: readonly NodeId[], b: readonly NodeId[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
