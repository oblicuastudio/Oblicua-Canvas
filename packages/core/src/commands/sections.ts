import { invert, multiply } from '../geometry/matrix';
import { type Rect, transformRect, unionRects } from '../geometry/rect';
import { ModelError } from '../model/errors';
import type { NodeId } from '../model/patch';
import { type DocumentStore, transformOf } from '../model/store';
import { type CommandContext, defineCommand } from '../session/command';
import { documentOrder, sceneTargets, topLevel } from './helpers';

/**
 * Secciones (formato 1.11, ADR 0060): zonas con nombre del lienzo para ordenar marcos, como en
 * Figma. Viven en la página o dentro de otra sección.
 */

/** Color de una sección nueva: un gris apenas más claro que el fondo de la página. */
export const SECTION_COLOR = { r: 0.173, g: 0.165, b: 0.2, a: 1 };
/** En una página de Pizarra (lienzo claro), las secciones son blancas, como en FigJam. */
export const WHITEBOARD_SECTION_COLOR = { r: 1, g: 1, b: 1, a: 1 };

/** Relleno de una sección nueva según la página en la que va. */
function sectionFills(doc: DocumentStore, parent: NodeId) {
  const page = doc.typeOf(parent) === 'page' ? parent : doc.pageOf(parent);
  const node = page === undefined ? undefined : doc.get(page);
  const whiteboard = node?.type === 'page' && node.mode === 'whiteboard';
  const color = whiteboard ? WHITEBOARD_SECTION_COLOR : SECTION_COLOR;
  return [{ type: 'solid' as const, color: { ...color } }];
}

/** Un contenedor que acepta secciones: la página o una sección. */
export function canHoldSections(doc: DocumentStore, id: NodeId): boolean {
  const type = doc.typeOf(id);
  return type === 'page' || type === 'section';
}

function boxIn(doc: DocumentStore, id: NodeId): Rect | undefined {
  const local = doc.localBounds(id);
  const transform = transformOf(doc.require(id));
  return local && transform ? transformRect(transform, local) : undefined;
}

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - 1e-6 &&
  inner.y >= outer.y - 1e-6 &&
  inner.x + inner.width <= outer.x + outer.width + 1e-6 &&
  inner.y + inner.height <= outer.y + outer.height + 1e-6;

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** Mete nodos en la sección sin moverlos en pantalla, en su orden. */
function adopt(ctx: CommandContext, section: NodeId, ids: readonly NodeId[]): void {
  const { doc, tx } = ctx;
  const toLocal = invert(doc.worldTransform(section));
  for (const id of documentOrder(doc, ids)) {
    const world = doc.worldTransform(id);
    tx.move(id, section);
    if (toLocal && transformOf(doc.require(id))) tx.set(id, 'transform', multiply(toLocal, world));
  }
}

export interface CreateSectionArgs {
  /** Página o sección donde va; por defecto, la página actual. */
  parent?: NodeId;
  /** Caja de la sección, en el espacio de `parent`. */
  rect: Rect;
  name: string;
}

/**
 * Crea una sección. Lo que ya estaba en el mismo contenedor y queda entero adentro pasa a ser
 * parte de ella (como al dibujar una sección en Figma). Devuelve su id y la selecciona.
 */
export const createSection = defineCommand<CreateSectionArgs, NodeId>({
  id: 'sections.create',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const parent = args.parent ?? ctx.currentPage;
    if (!canHoldSections(doc, parent)) {
      throw new ModelError('invalid-operation', 'Una sección va en la página o en otra sección');
    }
    const rect = {
      x: Math.round(args.rect.x),
      y: Math.round(args.rect.y),
      width: Math.max(1, Math.round(args.rect.width)),
      height: Math.max(1, Math.round(args.rect.height)),
    };
    const siblings = doc.childrenOf(parent);
    const contained = siblings.filter((id) => {
      const box = boxIn(doc, id);
      return box !== undefined && inside(box, rect);
    });
    // Va detrás de lo que queda a medias adentro (si no, lo taparía), como en Figma.
    const overlapping = siblings
      .filter((id) => !contained.includes(id))
      .filter((id) => {
        const box = boxIn(doc, id);
        return box !== undefined && overlaps(box, rect);
      })
      .map((id) => doc.indexOf(id));
    const section = tx.create(
      'section',
      {
        name: args.name,
        transform: [1, 0, 0, 1, rect.x, rect.y],
        size: { width: rect.width, height: rect.height },
        fills: sectionFills(doc, parent),
      },
      parent,
      overlapping.length > 0 ? Math.min(...overlapping) : undefined,
    );
    adopt(ctx, section, contained);
    ctx.select([section]);
    return section;
  },
});

export interface WrapInSectionArgs {
  ids?: readonly NodeId[];
  name: string;
  /** Margen alrededor de lo elegido (Figma deja 80). */
  padding?: number;
}

/** Mete lo elegido en una sección nueva que lo rodea con un margen ("Crear sección"). */
export const wrapInSection = defineCommand<WrapInSectionArgs, NodeId>({
  id: 'sections.wrap',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = topLevel(doc, sceneTargets(doc, args.ids ?? ctx.selection));
    const first = ids[0];
    if (first === undefined) throw new ModelError('invalid-operation', 'No hay nada elegido');
    const parent = doc.parentOf(first) as NodeId;
    if (!canHoldSections(doc, parent) || ids.some((id) => doc.parentOf(id) !== parent)) {
      throw new ModelError(
        'invalid-operation',
        'Para crear una sección, lo elegido tiene que estar en la página o en una misma sección',
      );
    }
    const bounds = unionRects(
      ids.map((id) => boxIn(doc, id)).filter((box): box is Rect => box !== undefined),
    );
    if (!bounds) throw new ModelError('invalid-operation', 'Lo elegido no tiene tamaño');
    const pad = args.padding ?? 80;
    const topIndex = Math.max(...ids.map((id) => doc.indexOf(id)));
    const section = tx.create(
      'section',
      {
        name: args.name,
        transform: [1, 0, 0, 1, Math.round(bounds.x - pad), Math.round(bounds.y - pad)],
        size: {
          width: Math.round(bounds.width + pad * 2),
          height: Math.round(bounds.height + pad * 2),
        },
        fills: sectionFills(doc, parent),
      },
      parent,
      topIndex + 1,
    );
    adopt(ctx, section, ids);
    ctx.select([section]);
    return section;
  },
});

export interface UngroupSectionArgs {
  ids?: readonly NodeId[];
}

/** Quita secciones dejando su contenido en el contenedor, sin moverlo ("Quitar la sección"). */
export const removeSections = defineCommand<UngroupSectionArgs | undefined, NodeId[]>({
  id: 'sections.remove',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const released: NodeId[] = [];
    for (const id of sceneTargets(doc, args?.ids ?? ctx.selection)) {
      if (doc.typeOf(id) !== 'section') continue;
      const parent = doc.parentOf(id) as NodeId;
      const index = doc.indexOf(id);
      const toParent = invert(doc.worldTransform(parent));
      const children = [...doc.childrenOf(id)];
      children.forEach((child, i) => {
        const world = doc.worldTransform(child);
        tx.move(child, parent, index + i);
        if (toParent && transformOf(doc.require(child))) {
          tx.set(child, 'transform', multiply(toParent, world));
        }
        released.push(child);
      });
      tx.delete(id);
    }
    ctx.select(released);
    return released;
  },
});
