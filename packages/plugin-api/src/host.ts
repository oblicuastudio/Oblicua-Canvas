/**
 * Lado del editor de la API de plugins: la fachada `oblicua.*` sobre los comandos del núcleo.
 *
 * El plugin nunca toca el modelo: cada operación ejecuta un comando (`createNode`,
 * `updateNodes`, `groupNodes`…) dentro de un **turno**. Un turno es una ejecución del plugin
 * (el código principal, un mensaje de la interfaz o un evento) y queda como un solo paso del
 * historial, que se sincroniza como cualquier otro cambio. Si el turno termina con un error sin
 * atrapar, no queda nada de lo que hizo.
 */
import {
  type CommandContext,
  createNode,
  createPage,
  defineCommand,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  ModelError,
  moveNodes,
  type NodeId,
  type Session,
  ungroupNodes,
  updateNodes,
} from '@oblicua-canvas/core';
import type { PluginManifest } from './manifest';
import type { PluginCreatableType, PluginNode, PluginNotifyOptions, PluginRect } from './types';

/** Error que ve el plugin (un `Error` común dentro del sandbox). */
export class PluginApiError extends Error {
  override readonly name = 'PluginApiError';
}

/** Lo que el editor hace por el plugin fuera del documento. */
export interface PluginEnvironment {
  notify?(message: string, options: PluginNotifyOptions): void;
  postToUi?(message: unknown): void;
  resizeUi?(width: number, height: number): void;
  setUiVisible?(visible: boolean): void;
  /** La parte de la página que se ve. */
  viewport?(): PluginRect | undefined;
  /** Encuadra la selección (después del turno: recién ahí queda aplicada). */
  zoomToSelection?(): void;
  close?(message: string | undefined): void;
  log?(level: 'log' | 'info' | 'warn' | 'error', args: readonly string[]): void;
}

const CREATABLE: readonly PluginCreatableType[] = [
  'frame',
  'group',
  'rectangle',
  'ellipse',
  'polygon',
  'star',
  'line',
  'vector',
  'text',
];

/** Propiedades que un plugin no escribe directamente (las maneja el editor o tienen su función). */
const RESERVED = new Set(['id', 'type', 'children', 'parent', 'pluginData', 'componentRef']);

const SHORTCUTS = new Set(['x', 'y', 'width', 'height']);
const IDENTITY = [1, 0, 0, 1, 0, 0];

/** Límite de un valor de `setPluginData` (100 KB). */
export const MAX_PLUGIN_DATA = 100_000;

interface TurnState {
  readonly ctx: CommandContext;
  /** Contexto para los comandos del núcleo, sin tocar la selección ni la página del usuario. */
  readonly inner: CommandContext;
  selection: readonly NodeId[];
  page: NodeId;
}

interface TurnArgs {
  readonly host: PluginApiHost;
  readonly body: () => unknown;
}

/** Comando que envuelve un turno del plugin. */
export const pluginTurn = defineCommand<TurnArgs, unknown>({
  id: 'plugins.run',
  run(ctx, args) {
    return args.host.runTurn(ctx, args.body);
  },
});

export class PluginApiHost {
  readonly session: Session;
  readonly manifest: PluginManifest;
  private readonly env: PluginEnvironment;
  private state: TurnState | undefined;

  constructor(session: Session, manifest: PluginManifest, env: PluginEnvironment = {}) {
    this.session = session;
    this.manifest = manifest;
    this.env = env;
  }

  /** ¿Hay un turno en curso? */
  get inTurn(): boolean {
    return this.state !== undefined;
  }

  /**
   * Ejecuta `body` como un turno: un paso del historial. Si `body` lanza, el documento queda
   * igual y el error sale de acá.
   */
  turn<R>(body: () => R): R {
    if (this.state !== undefined) return body();
    if (this.session.gestureActive) {
      throw new PluginApiError('Hay una edición en curso; el plugin espera a que termine');
    }
    return this.session.execute(pluginTurn, { host: this, body }) as R;
  }

  /** Lo llama `pluginTurn`; no usar directamente. */
  runTurn(ctx: CommandContext, body: () => unknown): unknown {
    const state: TurnState = {
      ctx,
      inner: {
        tx: ctx.tx,
        doc: ctx.doc,
        get selection() {
          return state.selection;
        },
        get currentPage() {
          return state.page;
        },
        select: () => {},
        goToPage: () => {},
      },
      selection: ctx.selection,
      page: ctx.currentPage,
    };
    this.state = state;
    try {
      return body();
    } finally {
      this.state = undefined;
    }
  }

  /**
   * Punto de entrada del puente: ejecuta la operación `name` con argumentos JSON. Las de
   * lectura y escritura del documento necesitan un turno en curso.
   */
  call(name: string, args: readonly unknown[]): unknown {
    const op = this.operations[name];
    if (op === undefined) throw new PluginApiError(`oblicua.${name} no existe en la API 1`);
    try {
      return op(args);
    } catch (error) {
      if (error instanceof ModelError) throw new PluginApiError(error.message);
      throw error;
    }
  }

  // ── Operaciones ────────────────────────────────────────────────────────────────

  private readonly operations: Record<string, (args: readonly unknown[]) => unknown> = {
    getNode: ([id]) => {
      const turn = this.current();
      const nodeId = stringArg(id, 'id');
      return turn.ctx.doc.has(nodeId) && this.readable(nodeId) ? this.snapshot(nodeId) : null;
    },
    getChildren: ([id]) => {
      const nodeId = this.readableId(id);
      return this.current()
        .ctx.doc.childrenOf(nodeId)
        .map((child) => this.snapshot(child));
    },
    findAll: ([query, root]) => {
      const turn = this.current();
      const start = root === undefined || root === null ? turn.page : this.readableId(root);
      const q = (query ?? {}) as { type?: unknown; name?: unknown; nameContains?: unknown };
      const contains = typeof q.nameContains === 'string' ? q.nameContains.toLowerCase() : '';
      const found: PluginNode[] = [];
      const visit = (id: NodeId) => {
        for (const child of turn.ctx.doc.childrenOf(id)) {
          const node = turn.ctx.doc.require(child);
          const name = String(node.name ?? '');
          if (
            (q.type === undefined || node.type === q.type) &&
            (q.name === undefined || name === q.name) &&
            (contains === '' || name.toLowerCase().includes(contains))
          ) {
            found.push(this.snapshot(child));
          }
          visit(child);
        }
      };
      visit(start);
      return found;
    },
    currentPage: () => this.snapshot(this.current().page),
    getPages: () => {
      this.requireDocumentAccess('oblicua.getPages');
      const { doc } = this.current().ctx;
      return doc.pages().map((page) => this.snapshot(page));
    },
    selection: () => {
      const turn = this.current();
      return turn.selection
        .filter((id) => turn.ctx.doc.has(id) && this.readable(id))
        .map((id) => this.snapshot(id));
    },
    getBounds: ([id]) => {
      const box = this.current().ctx.doc.worldBounds(this.readableId(id));
      return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
    },
    getViewport: () => this.env.viewport?.() ?? { x: 0, y: 0, width: 0, height: 0 },
    zoomToSelection: () => this.env.zoomToSelection?.(),
    setSelection: ([ids]) => {
      const turn = this.current();
      const list = idList(ids).map((id) => this.readableId(id));
      for (const id of list) {
        if (turn.ctx.doc.pageOf(id) !== turn.page || id === turn.page) {
          throw new PluginApiError('Solo se pueden seleccionar capas de la página actual');
        }
      }
      turn.selection = list;
      turn.ctx.select(list);
    },
    create: ([type, props, options]) => {
      const turn = this.writing();
      if (!CREATABLE.includes(type as PluginCreatableType)) {
        throw new PluginApiError(`No se puede crear "${String(type)}" desde un plugin`);
      }
      const opts = (options ?? {}) as { parent?: unknown; index?: unknown };
      const parent = opts.parent === undefined ? turn.page : this.writableId(opts.parent);
      // El tamaño de un texto se ajusta solo a lo que dice; este es el de partida.
      const size = type === 'text' ? { width: 100, height: 20 } : { width: 100, height: 100 };
      const input = this.cleanProps(props, { size });
      input.size ??= size;
      const id = createNode.run(turn.inner, {
        type: type as PluginCreatableType,
        props: input as never,
        parent,
        ...(typeof opts.index === 'number' ? { index: opts.index } : {}),
        select: false,
      });
      return this.snapshot(id);
    },
    update: ([id, props]) => {
      const turn = this.writing();
      const nodeId = this.writableId(id);
      const node = turn.ctx.doc.require(nodeId) as unknown as Record<string, unknown>;
      const current: { transform?: readonly number[]; size?: { width: number; height: number } } =
        {};
      if (Array.isArray(node.transform)) current.transform = node.transform as number[];
      if (node.size !== undefined) current.size = node.size as { width: number; height: number };
      const clean = this.cleanProps(props, current);
      updateNodes.run(turn.inner, { ids: [nodeId], props: clean });
      return this.snapshot(nodeId);
    },
    duplicate: ([ids]) => {
      const turn = this.writing();
      const list = idList(ids).map((id) => this.writableId(id));
      return duplicateNodes.run(turn.inner, { ids: list }).map((id) => this.snapshot(id));
    },
    remove: ([ids]) => {
      const turn = this.writing();
      const list = idList(ids).map((id) => this.writableId(id));
      const pages = list.filter((id) => turn.ctx.doc.typeOf(id) === 'page');
      if (pages.length > 0) this.requireDocumentAccess('Borrar páginas');
      deleteNodes.run(turn.inner, { ids: list });
      turn.selection = turn.selection.filter((id) => turn.ctx.doc.has(id));
      if (!turn.ctx.doc.has(turn.page)) {
        const first = turn.ctx.doc.pages()[0] as NodeId;
        turn.page = first;
        turn.ctx.goToPage(first);
      }
      turn.ctx.select(turn.selection);
    },
    move: ([ids, parent, index]) => {
      const turn = this.writing();
      const list = idList(ids).map((id) => this.writableId(id));
      moveNodes.run(turn.inner, {
        ids: list,
        parent: this.writableId(parent),
        ...(typeof index === 'number' ? { index } : {}),
      });
    },
    group: ([ids, name]) => {
      const turn = this.writing();
      const list = idList(ids).map((id) => this.writableId(id));
      if (list.length === 0) throw new PluginApiError('oblicua.group necesita al menos una capa');
      const groupId = groupNodes.run(turn.inner, {
        ids: list,
        ...(typeof name === 'string' ? { name } : {}),
      });
      return this.snapshot(groupId);
    },
    ungroup: ([id]) => {
      const turn = this.writing();
      return ungroupNodes.run(turn.inner, { ids: [this.writableId(id)] });
    },
    createPage: ([name]) => {
      const turn = this.writing();
      this.requireDocumentAccess('oblicua.createPage');
      const id = createPage.run(turn.inner, typeof name === 'string' ? { name } : undefined);
      return this.snapshot(id);
    },
    setCurrentPage: ([id]) => {
      const turn = this.current();
      this.requireDocumentAccess('oblicua.setCurrentPage');
      const pageId = stringArg(id, 'id');
      if (!turn.ctx.doc.has(pageId) || turn.ctx.doc.typeOf(pageId) !== 'page') {
        throw new PluginApiError(`No existe la página "${pageId}"`);
      }
      turn.page = pageId;
      turn.selection = [];
      turn.ctx.goToPage(pageId);
      turn.ctx.select([]);
    },
    getPluginData: ([id, key]) => {
      const nodeId = this.readableId(id);
      return this.pluginDataOf(nodeId)[stringArg(key, 'key')] ?? '';
    },
    getPluginDataKeys: ([id]) => Object.keys(this.pluginDataOf(this.readableId(id))),
    setPluginData: ([id, key, value]) => {
      const turn = this.writing();
      const nodeId = this.writableId(id);
      const k = stringArg(key, 'key');
      if (typeof value !== 'string') throw new PluginApiError('setPluginData guarda solo texto');
      if (value.length > MAX_PLUGIN_DATA) {
        throw new PluginApiError('El valor de setPluginData supera los 100 KB');
      }
      const all = (turn.ctx.doc.require(nodeId).pluginData ?? {}) as Record<
        string,
        Record<string, string>
      >;
      const own = { ...(all[this.manifest.id] ?? {}) };
      if (value === '') delete own[k];
      else own[k] = value;
      const next = { ...all };
      if (Object.keys(own).length === 0) delete next[this.manifest.id];
      else next[this.manifest.id] = own;
      turn.ctx.tx.set(nodeId, 'pluginData', next);
    },
    notify: ([message, options]) => {
      const opts = (options ?? {}) as { error?: unknown; timeout?: unknown };
      this.env.notify?.(String(message).slice(0, 500), {
        ...(opts.error === true ? { error: true } : {}),
        ...(typeof opts.timeout === 'number' ? { timeout: opts.timeout } : {}),
      });
    },
    'ui.postMessage': ([message]) => this.env.postToUi?.(message),
    'ui.resize': ([width, height]) => {
      const w = clamp(Number(width), 120, 1600);
      const h = clamp(Number(height), 80, 1200);
      this.env.resizeUi?.(w, h);
    },
    'ui.show': () => this.env.setUiVisible?.(true),
    'ui.hide': () => this.env.setUiVisible?.(false),
    closePlugin: ([message]) => this.env.close?.(typeof message === 'string' ? message : undefined),
    console: ([level, args]) => {
      const lvl = level === 'warn' || level === 'error' || level === 'info' ? level : 'log';
      this.env.log?.(lvl, Array.isArray(args) ? args.map(String) : []);
    },
  };

  // ── Auxiliares ─────────────────────────────────────────────────────────────────

  private current(): TurnState {
    if (this.state === undefined) {
      throw new PluginApiError('El documento solo se puede usar mientras corre el plugin');
    }
    return this.state;
  }

  private writing(): TurnState {
    const turn = this.current();
    if (this.session.readOnly) throw new PluginApiError('El documento es de solo lectura');
    return turn;
  }

  private requireDocumentAccess(what: string): void {
    if (this.manifest.access !== 'document') {
      throw new PluginApiError(`${what} necesita "access": "document" en el manifiesto`);
    }
  }

  /** Con acceso `page`, solo la página actual y lo que tiene adentro. */
  private readable(id: NodeId): boolean {
    const { ctx, page } = this.current();
    if (this.manifest.access === 'document') return true;
    return ctx.doc.pageOf(id) === page;
  }

  private readableId(id: unknown): NodeId {
    const nodeId = stringArg(id, 'id');
    if (!this.current().ctx.doc.has(nodeId))
      throw new PluginApiError(`No existe la capa "${nodeId}"`);
    if (!this.readable(nodeId)) {
      throw new PluginApiError(`"${nodeId}" está en otra página (el plugin tiene acceso "page")`);
    }
    return nodeId;
  }

  private writableId(id: unknown): NodeId {
    const nodeId = this.readableId(id);
    if (nodeId === this.current().ctx.doc.rootId) {
      throw new PluginApiError('El documento no se puede modificar así');
    }
    return nodeId;
  }

  private pluginDataOf(id: NodeId): Record<string, string> {
    const all = this.current().ctx.doc.require(id).pluginData as
      | Record<string, Record<string, string>>
      | undefined;
    return { ...(all?.[this.manifest.id] ?? {}) };
  }

  /**
   * Limpia las propiedades que manda el plugin: saca las reservadas y traduce los atajos
   * `x`, `y`, `width` y `height` a `transform` y `size` (sobre los valores actuales).
   */
  private cleanProps(
    props: unknown,
    current: { transform?: readonly number[]; size?: { width: number; height: number } },
  ): Record<string, unknown> {
    if (
      props !== undefined &&
      (typeof props !== 'object' || props === null || Array.isArray(props))
    ) {
      throw new PluginApiError('Las propiedades tienen que ser un objeto');
    }
    const raw = (props ?? {}) as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (RESERVED.has(key) || SHORTCUTS.has(key)) continue;
      result[key] = value;
    }
    if (raw.x !== undefined || raw.y !== undefined) {
      const next = [
        ...((result.transform as number[] | undefined) ?? current.transform ?? IDENTITY),
      ];
      if (raw.x !== undefined) next[4] = finiteArg(raw.x, 'x');
      if (raw.y !== undefined) next[5] = finiteArg(raw.y, 'y');
      result.transform = next;
    }
    if (raw.width !== undefined || raw.height !== undefined) {
      const base = (result.size as { width: number; height: number } | undefined) ??
        current.size ?? { width: 0, height: 0 };
      result.size = {
        width: raw.width === undefined ? base.width : finiteArg(raw.width, 'width'),
        height: raw.height === undefined ? base.height : finiteArg(raw.height, 'height'),
      };
    }
    return result;
  }

  /** Copia JSON de un nodo, con `parent`, `children`, `x`, `y`, `width` y `height`. */
  private snapshot(id: NodeId): PluginNode {
    const { doc } = this.current().ctx;
    const node = doc.require(id) as unknown as Record<string, unknown>;
    const copy = JSON.parse(JSON.stringify(node)) as Record<string, unknown>;
    delete copy.pluginData;
    const transform = node.transform as number[] | undefined;
    const size = node.size as { width: number; height: number } | undefined;
    return {
      ...copy,
      id,
      type: String(node.type),
      name: String(node.name ?? ''),
      parent: doc.parentOf(id) ?? null,
      children: [...doc.childrenOf(id)],
      ...(transform ? { x: transform[4], y: transform[5] } : {}),
      ...(size ? { width: size.width, height: size.height } : {}),
    };
  }
}

function stringArg(value: unknown, name: string): string {
  if (typeof value !== 'string' || value === '') {
    throw new PluginApiError(`"${name}" tiene que ser un texto`);
  }
  return value;
}

function finiteArg(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new PluginApiError(`"${name}" tiene que ser un número`);
  }
  return value;
}

function idList(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (!Array.isArray(value)) throw new PluginApiError('Se esperaba un id o una lista de ids');
  return value.map((id) => stringArg(id, 'id'));
}

function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
}
