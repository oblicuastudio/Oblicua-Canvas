import { createId } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { type LoroDoc, LoroMap } from 'loro-crdt';
import { COMMENTS_MAP, readComments, writeComments } from './comments';
import { fileFromLoro } from './session';

/**
 * Historial de versiones (P1, ADR 0059). Un punto de versión es un nombre con las *frontiers*
 * de Loro de ese momento: como Loro guarda toda la historia, cualquier punto se puede volver a
 * ver (`forkAt`) o restaurar (`revertTo`) sin guardar copias del contenido.
 *
 * Los puntos viven en el mismo documento, en un mapa propio (`versions`), fuera del árbol y del
 * historial de deshacer, como los comentarios: viajan por el mismo camino que el diseño
 * (guardado local, pestañas, servidor) y los ve toda la gente del archivo.
 */
export const VERSIONS_MAP = 'versions';
const ORIGIN = 'oblicua-canvas:versiones';
const RESTORE_ORIGIN = 'oblicua-canvas:restaurar';

export interface VersionFrontier {
  peer: `${number}`;
  counter: number;
}

export interface VersionPoint {
  id: string;
  /** Vacío en los guardados automáticos. */
  name: string;
  description?: string;
  /** Milisegundos. */
  createdAt: number;
  author?: string;
  /** Guardado automático (cada tanto mientras se edita), no uno con nombre. */
  auto?: boolean;
  frontiers: VersionFrontier[];
}

export interface NewVersion {
  name?: string;
  description?: string;
  author?: string;
  auto?: boolean;
  /** Estado del punto (por defecto, el de ahora): los automáticos guardan el de antes del cambio. */
  at?: VersionFrontier[];
}

export interface VersionStoreOptions {
  now?: () => number;
  idGenerator?: () => string;
  /**
   * Después de restaurar: el árbol de Loro cambió sin pasar por la sesión, así que el modelo
   * del editor se tiene que volver a leer (`LoroBackend.reconcileFromLoro`).
   */
  reconcile?: () => void;
}

/** No se pueden guardar ni restaurar versiones (un enlace de solo lectura). */
export class VersionsReadOnlyError extends Error {
  override readonly name = 'VersionsReadOnlyError';
}

function readPoint(raw: unknown): VersionPoint | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== 'string' || typeof value.createdAt !== 'number') return undefined;
  if (!Array.isArray(value.frontiers)) return undefined;
  const frontiers = value.frontiers.filter(
    (item): item is VersionFrontier =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as VersionFrontier).peer === 'string' &&
      typeof (item as VersionFrontier).counter === 'number',
  );
  return {
    id: value.id,
    name: typeof value.name === 'string' ? value.name : '',
    createdAt: value.createdAt,
    frontiers,
    ...(typeof value.description === 'string' && value.description
      ? { description: value.description }
      : {}),
    ...(typeof value.author === 'string' && value.author ? { author: value.author } : {}),
    ...(value.auto === true ? { auto: true } : {}),
  };
}

/** Los puntos de versión del documento, del más nuevo al más viejo. */
export function readVersions(doc: LoroDoc): VersionPoint[] {
  const raw = doc.getMap(VERSIONS_MAP).toJSON() as Record<string, unknown>;
  return Object.values(raw)
    .map(readPoint)
    .filter((point): point is VersionPoint => point !== undefined)
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}

export class VersionStore {
  private readonly doc: LoroDoc;
  private readonly map: LoroMap;
  private readonly now: () => number;
  private readonly nextId: () => string;
  private readonly reconcile: (() => void) | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;
  private readOnly = false;

  constructor(doc: LoroDoc, options: VersionStoreOptions = {}) {
    this.doc = doc;
    this.map = doc.getMap(VERSIONS_MAP);
    this.now = options.now ?? Date.now;
    this.nextId = options.idGenerator ?? createId;
    this.reconcile = options.reconcile;
    this.unsubscribe = this.map.subscribe(() => {
      for (const listener of this.listeners) listener();
    });
  }

  setReadOnly(readOnly: boolean): void {
    this.readOnly = readOnly;
  }

  list(): VersionPoint[] {
    return readVersions(this.doc);
  }

  /** El estado de ahora, para guardarlo después como punto (`save({ at })`). */
  current(): VersionFrontier[] {
    return this.doc.frontiers() as VersionFrontier[];
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private assertWritable(): void {
    if (this.readOnly) throw new VersionsReadOnlyError('Con este enlace solo se puede ver');
  }

  /** Guarda un punto con el estado de ahora. */
  save(version: NewVersion = {}): VersionPoint {
    this.assertWritable();
    // Lo pendiente entra antes, así el punto lo incluye.
    this.doc.commit();
    const point: VersionPoint = {
      id: this.nextId(),
      name: version.name?.trim() ?? '',
      createdAt: this.now(),
      frontiers: version.at ?? (this.doc.frontiers() as VersionFrontier[]),
      ...(version.description?.trim() ? { description: version.description.trim() } : {}),
      ...(version.author ? { author: version.author } : {}),
      ...(version.auto ? { auto: true } : {}),
    };
    this.write(point);
    this.doc.commit({ origin: ORIGIN });
    return point;
  }

  /** Cambia el nombre o la descripción. Un guardado automático con nombre pasa a ser propio. */
  rename(id: string, name: string, description?: string): void {
    this.assertWritable();
    const point = this.list().find((entry) => entry.id === id);
    if (!point) return;
    const { auto: _auto, description: _description, ...rest } = point;
    this.write({
      ...rest,
      name: name.trim(),
      ...(description?.trim() ? { description: description.trim() } : {}),
      ...(point.auto && !name.trim() ? { auto: true } : {}),
    });
    this.doc.commit({ origin: ORIGIN });
  }

  remove(id: string): void {
    this.assertWritable();
    this.map.delete(id);
    this.doc.commit({ origin: ORIGIN });
  }

  /** El documento como estaba en ese punto (para verlo o duplicarlo). */
  fileAt(id: string): OblicuaFile | undefined {
    const point = this.list().find((entry) => entry.id === id);
    if (!point) return undefined;
    return fileFromLoro(this.doc.forkAt(point.frontiers));
  }

  /**
   * Vuelve el diseño a como estaba en ese punto, con un cambio nuevo (la historia no se pierde:
   * antes se guarda un punto con lo de ahora). Los comentarios y la lista de versiones quedan
   * como están.
   */
  restore(id: string, before: NewVersion = {}): VersionPoint | undefined {
    this.assertWritable();
    const point = this.list().find((entry) => entry.id === id);
    if (!point) return undefined;
    const backup = this.save({ auto: true, ...before });
    const versions = this.map.toJSON() as Record<string, unknown>;
    const comments = readComments(this.doc);

    this.doc.revertTo(point.frontiers);
    this.doc.commit({ origin: RESTORE_ORIGIN });

    // `revertTo` vuelve todo el documento: se reponen las versiones y los comentarios.
    const now = this.map.toJSON() as Record<string, unknown>;
    for (const [key, value] of Object.entries(versions)) {
      if (JSON.stringify(now[key]) === JSON.stringify(value)) continue;
      const restored = readPoint(value);
      if (restored) this.write(restored);
    }
    for (const key of Object.keys(now)) if (!(key in versions)) this.map.delete(key);
    const commentsMap = this.doc.getMap(COMMENTS_MAP);
    const current = new Map(readComments(this.doc).map((thread) => [thread.id, thread]));
    const changed = comments.filter(
      (thread) => JSON.stringify(current.get(thread.id)) !== JSON.stringify(thread),
    );
    for (const thread of changed) commentsMap.delete(thread.id);
    writeComments(this.doc, changed);
    for (const id of current.keys()) {
      if (!comments.some((thread) => thread.id === id)) commentsMap.delete(id);
    }
    this.doc.commit({ origin: ORIGIN });
    this.reconcile?.();
    return backup;
  }

  private write(point: VersionPoint): void {
    const target = this.map.setContainer(point.id, new LoroMap());
    const { frontiers, ...fields } = point;
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) target.set(key, value as never);
    }
    target.set('frontiers', frontiers.map((frontier) => ({ ...frontier })) as never);
  }

  dispose(): void {
    this.unsubscribe();
    this.listeners.clear();
  }
}
