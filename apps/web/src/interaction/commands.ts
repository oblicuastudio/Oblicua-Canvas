import {
  applyToPoint,
  boxInParent,
  type CommandContext,
  type DocumentStore,
  defineCommand,
  duplicateNodes,
  groupNodes,
  isUpright,
  ModelError,
  moveNodes,
  multiply,
  type NodeId,
  type Rect,
  rectsIntersect,
  rotation,
  sceneTargets,
  transformNodes,
  transformOf,
  translation,
  unionRects,
} from '@oblicua-canvas/core';
import {
  AutoLayout,
  Constraints,
  isFrameLike,
  isGroupLike,
  LayoutChild,
} from '@oblicua-canvas/format';
import {
  buildFlow,
  DEFAULT_LAYOUT_GAP,
  type Flow,
  inferLayout,
  inferPadding,
} from './infer-layout';

export interface DragNodesArgs {
  ids: readonly NodeId[];
  dx: number;
  dy: number;
  /** Arrastrar una copia y dejar el original en su lugar (Alt). */
  duplicate: boolean;
  /**
   * Contenedor donde soltar: el marco bajo el puntero o la página. `undefined` no cambia
   * de contenedor (por ejemplo, dentro de un grupo).
   */
  parent?: NodeId | undefined;
}

/**
 * Arrastre de la herramienta Mover: desplaza (o duplica y desplaza) y, al soltar sobre otro
 * marco, pasa los nodos a ese marco sin moverlos en pantalla. Es un solo comando para que
 * el gesto quede como un solo paso del historial.
 */
export const dragNodes = defineCommand<DragNodesArgs, NodeId[]>({
  id: 'nodes.drag',
  run(ctx, args) {
    const { doc } = ctx;
    let ids = args.ids.filter((id) => doc.has(id));
    if (args.duplicate) ids = duplicateNodes.run(ctx, { ids });
    if (args.dx !== 0 || args.dy !== 0) {
      transformNodes.run(ctx, { ids, matrix: translation(args.dx, args.dy) });
    }
    const parent = args.parent;
    if (parent !== undefined) {
      const moving = ids.filter((id) => {
        const current = doc.parentOf(id);
        return (
          current !== parent &&
          current !== undefined &&
          !isGroupLike(doc.typeOf(current)) &&
          id !== parent &&
          !doc.isAncestorOf(id, parent)
        );
      });
      if (moving.length > 0) moveNodes.run(ctx, { ids: moving, parent });
    }
    // Dentro de un auto-layout (el suyo o uno nuevo), va al lugar donde se soltó.
    if (args.dx !== 0 || args.dy !== 0) reorderInLayout(ctx, ids);
    ctx.select(ids);
    return ids;
  },
});

interface LayoutHost {
  readonly layout?: AutoLayout;
  readonly layoutChild?: LayoutChild;
}
const layoutOf = (doc: DocumentStore, id: NodeId | undefined): AutoLayout | undefined =>
  id === undefined ? undefined : (doc.get(id) as LayoutHost | undefined)?.layout;
const isAbsolute = (doc: DocumentStore, id: NodeId) =>
  (doc.get(id) as LayoutHost | undefined)?.layoutChild?.absolute === true;

/** El auto-layout que acomoda a todos estos nodos (hermanos, y ninguno en posición absoluta). */
function sharedLayout(
  doc: DocumentStore,
  ids: readonly NodeId[],
): { parent: NodeId; layout: AutoLayout } | undefined {
  const parent = ids[0] === undefined ? undefined : doc.parentOf(ids[0]);
  const layout = layoutOf(doc, parent);
  if (parent === undefined || !layout) return undefined;
  if (ids.some((id) => doc.parentOf(id) !== parent || isAbsolute(doc, id))) return undefined;
  return { parent, layout };
}

/**
 * Arrastrar dentro de un auto-layout reordena (como Figma): el nodo queda en el lugar que le
 * toca por donde lo soltaron, y el auto-layout lo acomoda. En una grilla o con varias filas, el
 * lugar es el de lectura: de izquierda a derecha y de arriba hacia abajo.
 */
function reorderInLayout(ctx: CommandContext, ids: readonly NodeId[]): void {
  const { doc, tx } = ctx;
  const shared = sharedLayout(doc, ids);
  if (!shared) return;
  const { parent, layout } = shared;
  const moving = new Set(ids);
  const box = unionRects(
    ids.map((id) => boxInParent(doc, id)).filter((rect) => rect !== undefined),
  );
  if (!box) return;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const manyRows = layout.mode === 'grid' || layout.wrap;
  /** ¿El hermano va antes que lo que se suelta? */
  const goesBefore = (sibling: Rect): boolean => {
    const middle = { x: sibling.x + sibling.width / 2, y: sibling.y + sibling.height / 2 };
    if (!manyRows) return layout.mode === 'vertical' ? middle.y < center.y : middle.x < center.x;
    if (center.y > sibling.y + sibling.height) return true;
    if (center.y < sibling.y) return false;
    return middle.x < center.x;
  };
  const remaining = doc.childrenOf(parent).filter((id) => !moving.has(id));
  let index = 0;
  remaining.forEach((sibling, i) => {
    const rect = isAbsolute(doc, sibling) ? undefined : boxInParent(doc, sibling);
    if (rect && goesBefore(rect)) index = i + 1;
  });
  const ordered = doc.childrenOf(parent).filter((id) => moving.has(id));
  ordered.forEach((id, k) => {
    tx.move(id, parent, index + k);
  });
}

export interface StepInLayoutArgs {
  ids: readonly NodeId[];
  dx: number;
  dy: number;
}

/** ¿Las flechas cambian el orden de esto, en vez de moverlo? */
export const stepsInLayout = (doc: DocumentStore, ids: readonly NodeId[]): boolean =>
  sharedLayout(doc, ids) !== undefined;

/**
 * Las flechas dentro de un auto-layout cambian el orden (como Figma): la posición la decide el
 * auto-layout. En una grilla, arriba y abajo saltan una fila.
 */
export const stepInLayout = defineCommand<StepInLayoutArgs>({
  id: 'layout.step',
  run(ctx, { ids, dx, dy }) {
    const { doc, tx } = ctx;
    const shared = sharedLayout(doc, ids);
    if (!shared) return;
    const { parent, layout } = shared;
    const columns = layout.mode === 'grid' ? Math.max(1, layout.columns.length) : 0;
    const step =
      layout.mode === 'vertical' ? Math.sign(dy) : Math.sign(dx) || Math.sign(dy) * columns;
    if (step === 0) return;
    const siblings = doc.childrenOf(parent);
    const moving = siblings.filter((id) => ids.includes(id));
    const rest = siblings.filter((id) => !ids.includes(id));
    const edge = siblings.indexOf((step > 0 ? moving.at(-1) : moving[0]) as NodeId);
    // Cuántos de los que se quedan van antes, y un lugar más (o menos).
    const passed = siblings.slice(0, edge).filter((id) => !ids.includes(id)).length;
    const index = passed + step;
    if (index < 0 || index > rest.length) return;
    moving.forEach((id, k) => {
      tx.move(id, parent, index + k);
    });
  },
});

export interface RotateEachArgs {
  ids: readonly NodeId[];
  /** Ángulo final de cada nodo, en radianes (sentido horario en pantalla). */
  angle: number;
}

/**
 * Lleva cada nodo al mismo ángulo, girándolo alrededor de su propio centro. Es el campo
 * "Rotación" del panel de propiedades; con un solo nodo equivale a rotarlo.
 */
export const rotateEach = defineCommand<RotateEachArgs>({
  id: 'nodes.rotate',
  run(ctx, args) {
    for (const id of args.ids) {
      if (!ctx.doc.has(id)) continue;
      const box = ctx.doc.localBounds(id);
      if (!box) continue;
      const world = ctx.doc.worldTransform(id);
      const center = applyToPoint(world, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      const current = Math.atan2(world[1], world[0]);
      const matrix = multiply(
        translation(center.x, center.y),
        multiply(rotation(args.angle - current), translation(-center.x, -center.y)),
      );
      transformNodes.run(ctx, { ids: [id], matrix });
    }
  },
});

export interface TidyNodesArgs {
  ids: readonly NodeId[];
}

/**
 * Ordenar (como "Tidy up" de Figma): deja lo elegido en una fila, una columna o una grilla pareja,
 * según cómo está, con el mismo espacio entre todas. La primera esquina no se mueve.
 */
export const tidyNodes = defineCommand<TidyNodesArgs>({
  id: 'nodes.tidy',
  run(ctx, args) {
    const { doc } = ctx;
    const items = sceneTargets(doc, args.ids).flatMap((id) => {
      const box = doc.worldBounds(id);
      const arranged = layoutOf(doc, doc.parentOf(id)) !== undefined && !isAbsolute(doc, id);
      return box && !arranged ? [{ id, box }] : [];
    });
    if (items.length < 2) return;
    const boxes = items.map((item) => item.box);
    const origin = unionRects(boxes) as Rect;
    const { mode, order, gap, counterGap, counterAlign, rows } = inferLayout(boxes);
    const place = (index: number, x: number, y: number) => {
      const { id, box } = items[index] as { id: NodeId; box: Rect };
      const [dx, dy] = [Math.round(x) - box.x, Math.round(y) - box.y];
      if (dx !== 0 || dy !== 0) transformNodes.run(ctx, { ids: [id], matrix: translation(dx, dy) });
    };
    if (rows.length > 0) {
      const widths: number[] = [];
      for (const row of rows) {
        row.forEach((index, column) => {
          widths[column] = Math.max(widths[column] ?? 0, (boxes[index] as Rect).width);
        });
      }
      let y = origin.y;
      for (const row of rows) {
        let x = origin.x;
        row.forEach((index, column) => {
          place(index, x, y);
          x += (widths[column] ?? 0) + gap;
        });
        y += Math.max(...row.map((index) => (boxes[index] as Rect).height)) + counterGap;
      }
      return;
    }
    const share = { start: 0, center: 0.5, end: 1 }[counterAlign];
    let cursor = mode === 'horizontal' ? origin.x : origin.y;
    for (const index of order) {
      const box = boxes[index] as Rect;
      if (mode === 'horizontal') {
        place(index, cursor, origin.y + (origin.height - box.height) * share);
        cursor += box.width + gap;
      } else {
        place(index, origin.x + (origin.width - box.width) * share, cursor);
        cursor += box.height + gap;
      }
    }
  },
});

/** Una pantalla (y no una tarjeta): al agregarle auto-layout conserva su tamaño. */
const SCREEN = { width: 320, height: 480 };

/**
 * Le agrega auto-layout a un marco respetando lo que ya tiene: dirección, orden, espacio,
 * márgenes y alineación salen de dónde están sus capas. Un marco vacío conserva su tamaño:
 * ajustarlo a nada lo dejaría en cero.
 */
function layoutFrame(ctx: CommandContext, id: NodeId): void {
  const { doc, tx } = ctx;
  const node = doc.require(id);
  const children = doc.childrenOf(id).filter((child) => {
    const props = doc.require(child);
    return (!('visible' in props) || props.visible) && !isAbsolute(doc, child);
  });
  const placed = children.flatMap((child) => {
    const box = boxInParent(doc, child);
    return box ? [{ id: child, box }] : [];
  });
  if (placed.length === 0 || !('size' in node)) {
    const layout = {
      mode: 'vertical',
      gap: DEFAULT_LAYOUT_GAP,
      sizing: { horizontal: 'fixed', vertical: 'fixed' },
    };
    tx.set(id, 'layout', AutoLayout.parse(layout));
    return;
  }
  // Un fondo que cubre el marco no entra en ninguna fila: queda donde está.
  const { width, height } = node.size;
  const covers = ({ box }: Placed) =>
    placed.length > 1 &&
    ((box.width >= width * 0.9 && box.height >= height * 0.9) ||
      // Un adorno que se sale del marco, tampoco.
      box.x < -1 ||
      box.y < -1 ||
      box.x + box.width > width + 1 ||
      box.y + box.height > height + 1);
  const screen = width >= SCREEN.width && height >= SCREEN.height;
  let backgrounds = placed.filter(covers);
  let items = placed.filter((item) => !covers(item));
  if (items.length === 0) [items, backgrounds] = [placed, []];
  let flow = buildFlow(
    items.map((item) => item.box),
    screen,
  );
  while (flow.kind === 'pile') {
    // Una tarjeta con todo lo demás encima también es un fondo.
    const { box } = flow;
    const back = items.find(
      (item) => item.box.width >= box.width - 1 && item.box.height >= box.height - 1,
    );
    if (!back) break;
    backgrounds.push(back);
    items = items.filter((item) => item !== back);
    flow = buildFlow(
      items.map((item) => item.box),
      screen,
    );
  }
  // Lo intercalado (hay capas de un mismo bloque atrás y adelante suyo) va en un grupo con ellas,
  // también fuera del flujo: si no, taparía o quedaría tapado.
  const rank = new Map(placed.map((item, index) => [item.id, index]));
  const under = (a: Placed, b: Placed) =>
    (rank.get(a.id) ?? 0) < (rank.get(b.id) ?? 0) && rectsIntersect(a.box, b.box);
  for (;;) {
    const units = unitsOf(flow, items);
    const mixed = backgrounds.find((back) => {
      const behind = units.findLastIndex((unit) => unit.some((item) => under(item, back)));
      const ahead = units.findIndex((unit) => unit.some((item) => under(back, item)));
      return behind >= 0 && ahead >= 0 && ahead <= behind;
    });
    if (!mixed) break;
    const together = [mixed];
    for (const member of together) {
      for (const item of items) {
        if (!together.includes(item) && rectsIntersect(item.box, member.box)) together.push(item);
      }
    }
    const ids = together
      .map((item) => item.id)
      .sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    const group = groupNodes.run(ctx, { ids });
    rank.set(group, rank.get(ids[0] as NodeId) ?? 0);
    backgrounds = [
      ...backgrounds.filter((item) => item !== mixed),
      { id: group, box: boxInParent(doc, group) as Rect },
    ];
    items = items.filter((item) => !together.includes(item));
    if (items.length === 0) break;
    flow = buildFlow(
      items.map((item) => item.box),
      screen,
    );
  }
  for (const { id: child } of backgrounds) {
    const before = (doc.require(child) as LayoutHost).layoutChild;
    tx.set(child, 'layoutChild', LayoutChild.parse({ ...before, absolute: true }));
  }
  if (items.length === 0) {
    // Todo quedó fuera del flujo: el marco queda listo para lo que se agregue.
    const sizing = { horizontal: 'fixed', vertical: 'fixed' };
    tx.set(id, 'layout', AutoLayout.parse({ mode: 'vertical', gap: DEFAULT_LAYOUT_GAP, sizing }));
    return;
  }
  const boxes = items.map((item) => item.box);
  const bounds = unionRects(boxes) as Rect;
  if (flow.kind !== 'stack') {
    // Una sola capa, o todo encimado: en una pantalla queda junto; si no, se acomoda en fila o
    // en columna, como en Figma.
    const { order, rows: _rows, ...inferred } = inferLayout(boxes);
    flow = {
      kind: 'stack',
      box: bounds,
      ...inferred,
      spread: false,
      flat: true,
      children: screen
        ? [flow]
        : order.map((index) => ({ kind: 'leaf', index, box: boxes[index] as Rect })),
    };
  }
  fillStack(ctx, id, flow, items, { x: 0, y: 0 }, screen);
  // Cada capa fuera del flujo vuelve a su lugar: adelante de las que tenía atrás.
  const known = new Map([...items, ...backgrounds].map((item) => [item.id, item]));
  const byRank = [...backgrounds].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  for (const back of byRank) {
    const others = doc.childrenOf(id).filter((other) => other !== back.id);
    const behind = others.findLastIndex((other) =>
      [other, ...doc.descendants(other)].some((member) => {
        const item = known.get(member);
        return item !== undefined && under(item, back);
      }),
    );
    tx.move(back.id, id, behind + 1);
  }
  const x = inferPadding(bounds.x, width - bounds.x - bounds.width);
  const y = inferPadding(bounds.y, height - bounds.y - bounds.height);
  // Con un fondo atrás, o en una pantalla, el marco conserva su tamaño.
  const keep = screen || backgrounds.length > 0;
  tx.set(
    id,
    'layout',
    AutoLayout.parse({
      ...stackLayout(flow, screen),
      padding: { left: x.start, right: x.end, top: y.start, bottom: y.end },
      sizing: {
        // Envolver necesita un ancho donde cortar.
        horizontal: x.hug && !keep && !flow.wrap ? 'hug' : 'fixed',
        vertical: y.hug && !keep ? 'hug' : 'fixed',
      },
    }),
  );
}

interface Placed {
  readonly id: NodeId;
  readonly box: Rect;
}
type Stack = Extract<Flow, { kind: 'stack' }>;

/** Las capas de cada bloque del primer nivel. */
function unitsOf(flow: Flow, items: readonly Placed[]): Placed[][] {
  const members = (part: Flow): Placed[] => {
    if (part.kind === 'leaf') return [items[part.index] as Placed];
    if (part.kind === 'pile') return part.indexes.map((index) => items[index] as Placed);
    return part.children.flatMap(members);
  };
  return flow.kind === 'stack' ? flow.children.map(members) : [members(flow)];
}

/** Corrimiento que se nota: con menos, no vale la pena otro marco. */
const OFFSET = 0.5;

/** Cuánto se corre cada hijo del borde del contenedor, en el eje contrario. */
const offsetOf = (stack: Stack, child: Flow) =>
  stack.mode === 'vertical' ? child.box.x - stack.box.x : child.box.y - stack.box.y;

/** ¿Alinear a todos por igual movería a alguno? Entonces van al inicio, cada uno con su margen. */
function needsOffsets(stack: Stack, exact: boolean): boolean {
  if ((stack.flat && !exact) || stack.wrap) return false;
  const vertical = stack.mode === 'vertical';
  const share = { start: 0, center: 0.5, end: 1 }[stack.counterAlign];
  const total = vertical ? stack.box.width : stack.box.height;
  return stack.children.some((child) => {
    const own = vertical ? child.box.width : child.box.height;
    return Math.abs(offsetOf(stack, child) - (total - own) * share) > OFFSET;
  });
}

const stackLayout = (stack: Stack, exact: boolean) => ({
  mode: stack.mode,
  wrap: stack.wrap,
  gap: stack.gap,
  counterGap: stack.counterGap,
  counterAlign: needsOffsets(stack, exact) ? ('start' as const) : stack.counterAlign,
});

/** Pone los hijos de una pila en su contenedor; `origin` es la esquina de este en el dibujo. */
function fillStack(
  ctx: CommandContext,
  container: NodeId,
  stack: Stack,
  items: readonly Placed[],
  origin: { x: number; y: number },
  exact: boolean,
): void {
  const { doc, tx } = ctx;
  const put = (index: number, parent: NodeId, corner: { x: number; y: number }) => {
    const { id } = items[index] as Placed;
    const from = boxInParent(doc, id) as Rect;
    const { box } = items[index] as Placed;
    tx.move(id, parent, doc.childrenOf(parent).filter((other) => other !== id).length);
    const transform = transformOf(doc.require(id));
    const shift = translation(box.x - corner.x - from.x, box.y - corner.y - from.y);
    if (transform) tx.set(id, 'transform', multiply(shift, transform));
    return id;
  };
  const offsets = needsOffsets(stack, exact);
  for (const child of stack.children) {
    const offset = offsets ? offsetOf(stack, child) : 0;
    if (child.kind === 'leaf' && offset <= OFFSET) {
      put(child.index, container, origin);
      continue;
    }
    if (child.kind === 'pile' && offset <= OFFSET) {
      // En el orden en que estaban: lo de adelante sigue adelante.
      const order = [...child.indexes].sort(
        (a, b) => doc.indexOf((items[a] as Placed).id) - doc.indexOf((items[b] as Placed).id),
      );
      const ids = order.map((index) => put(index, container, origin));
      groupNodes.run(ctx, { ids });
      continue;
    }
    // Una sección con su propio auto-layout; el corrimiento va como margen.
    const vertical = stack.mode === 'vertical';
    const inner: Stack =
      child.kind === 'stack'
        ? child
        : {
            kind: 'stack',
            box: child.box,
            mode: stack.mode,
            wrap: false,
            gap: 0,
            counterGap: 0,
            counterAlign: 'start',
            spread: false,
            flat: false,
            children: [child],
          };
    const { box } = child;
    const fills = inner.spread && vertical && Math.abs(box.width + offset - stack.box.width) <= 2;
    const corner = { x: box.x - (vertical ? offset : 0), y: box.y - (vertical ? 0 : offset) };
    const frame = tx.create(
      'frame',
      {
        name: '',
        transform: [1, 0, 0, 1, corner.x - origin.x, corner.y - origin.y],
        size: {
          width: box.width + (vertical ? offset : 0),
          height: box.height + (vertical ? 0 : offset),
        },
        fills: [],
        clipsContent: false,
        layout: AutoLayout.parse({
          ...stackLayout(inner, exact),
          primaryAlign: fills ? 'space-between' : 'start',
          padding: vertical ? { left: offset } : { top: offset },
          sizing: { horizontal: fills || inner.wrap ? 'fixed' : 'hug', vertical: 'hug' },
        }),
        ...(fills ? { layoutChild: LayoutChild.parse({ horizontal: 'fill' }) } : {}),
      },
      container,
      doc.childrenOf(container).length,
    );
    fillStack(ctx, frame, inner, items, corner, exact);
  }
}

/** Lo que hace al aspecto de un fondo, y pasa del rectángulo al marco. */
const BACKGROUND_PROPS = [
  'fills',
  'strokes',
  'strokeWeight',
  'strokeAlign',
  'cornerRadius',
  'effects',
  'styleIds',
];

/** Margen al envolver una sola capa (un texto que pasa a ser un botón), como en Figma. */
const SINGLE_PADDING = 10;

export interface AddAutoLayoutArgs {
  ids?: readonly NodeId[];
  /** Nombre del marco que envuelve ("Marco 2"). */
  name: string;
}

/**
 * Agregar auto-layout (Mayús+A, como Figma). A un solo marco sin auto-layout se lo agrega. Otra
 * selección (formas, grupos, varios nodos del mismo contenedor) se envuelve en un marco nuevo,
 * sin relleno y ajustado a su contenido. En los dos casos, la dirección, el orden, el espacio y
 * la alineación salen de dónde están las capas. Devuelve el marco con auto-layout.
 */
export const addAutoLayout = defineCommand<AddAutoLayoutArgs, NodeId>({
  id: 'layout.add',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection);
    const first = ids[0];
    if (first === undefined) throw new ModelError('invalid-operation', 'No hay nada para acomodar');
    const only = ids.length === 1 ? doc.get(first) : undefined;
    if (only && isFrameLike(only.type) && (only as { layout?: unknown }).layout === undefined) {
      layoutFrame(ctx, first);
      ctx.select([first]);
      return first;
    }

    const parent = doc.parentOf(first) as NodeId;
    if (ids.some((id) => doc.parentOf(id) !== parent)) {
      throw new ModelError(
        'invalid-operation',
        'Para acomodar, las capas tienen que estar en el mismo contenedor',
      );
    }
    const boxes = ids.map((id) => boxInParent(doc, id) ?? { x: 0, y: 0, width: 0, height: 0 });
    const bounds = unionRects(boxes) as Rect;
    const pad = ids.length === 1 ? SINGLE_PADDING : 0;
    const topIndex = Math.max(...ids.map((id) => doc.indexOf(id)));
    const frame = tx.create(
      'frame',
      {
        name: args.name,
        transform: [1, 0, 0, 1, bounds.x - pad, bounds.y - pad],
        size: { width: bounds.width + pad * 2, height: bounds.height + pad * 2 },
        fills: [],
        clipsContent: false,
      },
      parent,
      topIndex + 1,
    );
    // Un rectángulo que cubre todo (el fondo de un botón) pasa a ser el fondo del marco: así crece
    // con lo que tiene adentro.
    const backing = ids.find((id, i) => {
      const box = boxes[i] as Rect;
      return (
        ids.length > 1 &&
        doc.typeOf(id) === 'rectangle' &&
        isUpright(doc, id) &&
        box.width >= bounds.width - 1 &&
        box.height >= bounds.height - 1
      );
    });
    if (backing !== undefined) {
      const look = doc.require(backing) as Record<string, unknown>;
      for (const key of BACKGROUND_PROPS) {
        if (look[key] !== undefined) tx.set(frame, key as never, look[key] as never);
      }
      tx.delete(backing);
    }
    const shift = translation(pad - bounds.x, pad - bounds.y);
    ids.forEach((id) => {
      if (id === backing) return;
      const transform = transformOf(doc.require(id));
      tx.move(id, frame, doc.childrenOf(frame).length);
      if (transform) tx.set(id, 'transform', multiply(shift, transform));
    });
    layoutFrame(ctx, frame);
    // Un marco que se acaba de crear abraza a su contenido, aunque sea grande.
    const layout = layoutOf(doc, frame) as AutoLayout;
    if (!layout.wrap && !doc.childrenOf(frame).some((id) => isAbsolute(doc, id))) {
      const sizing = { horizontal: 'hug' as const, vertical: 'hug' as const };
      tx.set(frame, 'layout', { ...layout, sizing });
    }
    ctx.select([frame]);
    return frame;
  },
});

export interface AddLayoutToFramesArgs {
  ids: readonly NodeId[];
}

/** Botón "+" del panel: agrega auto-layout a cada marco que todavía no tiene (sin envolver). */
export const addLayoutToFrames = defineCommand<AddLayoutToFramesArgs>({
  id: 'layout.add-to-frames',
  run(ctx, args) {
    for (const id of args.ids) {
      const node = ctx.doc.get(id) as { layout?: unknown } | undefined;
      if (!node || !isFrameLike(ctx.doc.typeOf(id)) || node.layout !== undefined) continue;
      layoutFrame(ctx, id);
    }
  },
});

const LAYOUT_SCHEMAS = { layout: AutoLayout, layoutChild: LayoutChild, constraints: Constraints };

export interface PatchLayoutArgs {
  ids: readonly NodeId[];
  key: keyof typeof LAYOUT_SCHEMAS;
  /** Campos a cambiar; `padding` y `sizing` se mezclan con lo que ya tienen. `undefined` quita. */
  patch: Readonly<Record<string, unknown>>;
  mergeKey?: string;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Cambia campos del auto-layout, de cómo se acomoda un hijo o de sus constraints, nodo por
 * nodo (cada uno conserva lo suyo). Un auto-layout se cambia solo donde ya existe; los demás
 * se crean con sus valores por defecto.
 */
export const patchLayout = defineCommand<PatchLayoutArgs>({
  id: 'layout.patch',
  run(ctx, args) {
    const schema = LAYOUT_SCHEMAS[args.key];
    for (const id of args.ids) {
      const node = ctx.doc.get(id) as Record<string, unknown> | undefined;
      if (!node) continue;
      const current = node[args.key];
      if (args.key === 'layout' && current === undefined) continue;
      const base = isPlain(current) ? current : {};
      const next: Record<string, unknown> = { ...base };
      for (const [field, value] of Object.entries(args.patch)) {
        const before = next[field];
        next[field] =
          (field === 'padding' || field === 'sizing') && isPlain(before) && isPlain(value)
            ? { ...before, ...value }
            : value;
        if (next[field] === undefined) delete next[field];
      }
      ctx.tx.set(id, args.key, schema.parse(next));
    }
  },
  mergeKey: (args) => args.mergeKey,
});

export interface SetResizingArgs {
  ids: readonly NodeId[];
  axis: 'horizontal' | 'vertical';
  value: 'fixed' | 'hug' | 'fill';
}

/**
 * Ancho o alto de un nodo como en Figma: fijo, ajustado al contenido o que llena el
 * contenedor. Un marco con auto-layout guarda "ajustar" en su `sizing`; un hijo de un
 * auto-layout (o un texto), en su `layoutChild`. Es un solo paso del historial.
 */
export const setResizing = defineCommand<SetResizingArgs>({
  id: 'layout.resizing',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const { axis, value } = args;
    const patch = (ids: readonly NodeId[], key: 'layout' | 'layoutChild', next: object) => {
      if (ids.length > 0)
        patchLayout.run(ctx, { ids, key, patch: next as PatchLayoutArgs['patch'] });
    };
    const inLayout = (id: NodeId) => layoutOf(doc, doc.parentOf(id)) !== undefined;
    const withLayout = args.ids.filter((id) => layoutOf(doc, id) !== undefined);
    patch(withLayout, 'layout', { sizing: { [axis]: value === 'hug' ? 'hug' : 'fixed' } });
    patch(
      args.ids.filter((id) => inLayout(id) || doc.typeOf(id) === 'text'),
      'layoutChild',
      { [axis]: value },
    );
    for (const id of args.ids) {
      const node = doc.get(id);
      if (node?.type !== 'text') continue;
      // El modo del texto acompaña: ajustado crece con lo escrito; con otro ancho, cambia de
      // renglón; con otro alto, queda fijo.
      const next =
        axis === 'vertical'
          ? value !== 'hug'
            ? 'none'
            : node.autoResize === 'none'
              ? 'height'
              : node.autoResize
          : value === 'hug'
            ? 'width-and-height'
            : node.autoResize === 'width-and-height'
              ? 'height'
              : node.autoResize;
      if (next !== node.autoResize) tx.set(id, 'autoResize', next);
    }
    // "Ajustar" y "Llenar" no pueden depender uno del otro en el mismo eje (como Figma).
    if (value === 'fill') {
      const parents = new Set(args.ids.map((id) => doc.parentOf(id)));
      for (const parent of parents) {
        const layout = layoutOf(doc, parent);
        if (parent === undefined || layout?.sizing[axis] !== 'hug' || layout.mode === 'grid') {
          continue;
        }
        const measured = doc
          .childrenOf(parent)
          .some(
            (id) =>
              !isAbsolute(doc, id) &&
              (doc.get(id) as LayoutHost | undefined)?.layoutChild?.[axis] !== 'fill',
          );
        if (layout.mode === axis || !measured) {
          patch([parent], 'layout', { sizing: { [axis]: 'fixed' } });
        }
      }
    }
    if (value === 'hug') {
      for (const id of withLayout) {
        if (layoutOf(doc, id)?.mode !== axis) continue;
        const filling = doc
          .childrenOf(id)
          .filter((child) => (doc.get(child) as LayoutHost).layoutChild?.[axis] === 'fill');
        patch(filling, 'layoutChild', { [axis]: 'fixed' });
      }
    }
  },
});
