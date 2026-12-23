/**
 * Tipos públicos de la API de plugins v1: lo que ve un plugin en el objeto global `oblicua`.
 *
 * Todo lo que cruza la frontera del sandbox es JSON: los nodos llegan como copias (no como
 * objetos vivos) y los cambios se piden con funciones. Documentación: docs/plugins/README.md.
 */

/** Copia de un nodo. Trae sus propiedades del formato `.ocanvas`, más `parent` y `children`. */
export interface PluginNode {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  /** Contenedor (`null` para el documento). */
  readonly parent: string | null;
  /** Ids de los hijos, de abajo hacia arriba. */
  readonly children: readonly string[];
  readonly [property: string]: unknown;
}

/** Tipos que se pueden crear con `oblicua.create`. */
export type PluginCreatableType =
  | 'frame'
  | 'group'
  | 'rectangle'
  | 'ellipse'
  | 'polygon'
  | 'star'
  | 'line'
  | 'vector'
  | 'text';

export interface PluginCreateOptions {
  /** Contenedor; por defecto, la página actual. */
  readonly parent?: string;
  /** Posición entre los hermanos; por defecto, arriba de todo. */
  readonly index?: number;
}

export interface PluginFindQuery {
  readonly type?: string;
  /** Nombre exacto. */
  readonly name?: string;
  /** Parte del nombre, sin distinguir mayúsculas. */
  readonly nameContains?: string;
}

/** Rectángulo en coordenadas de la página. */
export interface PluginRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PluginNotifyOptions {
  readonly error?: boolean;
  /** Milisegundos en pantalla (por defecto, 3000). */
  readonly timeout?: number;
}

export type PluginEvent = 'selectionchange' | 'pagechange' | 'close';

/** El objeto global `oblicua` dentro del sandbox. */
export interface OblicuaPluginApi {
  readonly apiVersion: '1';
  /** Identificador del plugin (el del manifiesto). */
  readonly pluginId: string;

  // ── Lectura ──
  getNode(id: string): PluginNode | null;
  getChildren(id: string): PluginNode[];
  /** Busca en el subárbol de `root` (por defecto, la página actual). */
  findAll(query?: PluginFindQuery, root?: string): PluginNode[];
  /** La página actual. */
  readonly currentPage: PluginNode;
  /** Todas las páginas (requiere acceso `document`). */
  getPages(): PluginNode[];
  /** La selección actual, en orden. */
  readonly selection: PluginNode[];
  /** Lo que ocupa la capa en la página, con todo lo que tiene adentro (`null` si nada). */
  getBounds(id: string): PluginRect | null;
  /** La parte de la página que se ve ahora. */
  getViewport(): PluginRect;

  // ── Cambios (cada turno del plugin es un solo paso del historial) ──
  create(
    type: PluginCreatableType,
    props?: Record<string, unknown>,
    options?: PluginCreateOptions,
  ): PluginNode;
  update(id: string, props: Record<string, unknown>): PluginNode;
  /** Copia capas en el lugar, cada una arriba de su original. Devuelve las copias. */
  duplicate(ids: string | readonly string[]): PluginNode[];
  remove(ids: string | readonly string[]): void;
  move(ids: string | readonly string[], parent: string, index?: number): void;
  group(ids: readonly string[], name?: string): PluginNode;
  ungroup(id: string): string[];
  setSelection(ids: readonly string[]): void;
  /** Encuadra la selección cuando termina el turno. */
  zoomToSelection(): void;
  /** Requiere acceso `document`. */
  createPage(name?: string): PluginNode;
  /** Requiere acceso `document`. */
  setCurrentPage(id: string): void;

  // ── Datos propios del plugin en cada nodo (se guardan en el archivo) ──
  getPluginData(id: string, key: string): string;
  setPluginData(id: string, key: string, value: string): void;
  getPluginDataKeys(id: string): string[];

  // ── Interfaz y ciclo de vida ──
  notify(message: string, options?: PluginNotifyOptions): void;
  readonly ui: {
    postMessage(message: unknown): void;
    onmessage: ((message: unknown) => void) | null;
    resize(width: number, height: number): void;
    show(): void;
    hide(): void;
  };
  on(event: PluginEvent, handler: (data: unknown) => void): void;
  off(event: PluginEvent, handler: (data: unknown) => void): void;
  /** Termina el plugin (cierra su interfaz). */
  closePlugin(message?: string): void;
}
