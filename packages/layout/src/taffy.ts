import {
  boxInParent,
  type DocumentStore,
  isUpright,
  type LayoutBox,
  type LayoutEngine,
  type NodeId,
} from '@oblicua-canvas/core';
import type { AutoLayout, GridTrack, LayoutChild } from '@oblicua-canvas/format';
import type * as Taffy from 'taffy-layout';

/**
 * Auto-layout con Taffy (ADR 0008 y 0033): traduce el modelo de diseñador del formato (fijo,
 * ajustar al contenido, llenar) a Flexbox y devuelve la caja de cada nodo acomodado, en el
 * espacio de su contenedor. El WASM se carga en diferido, la primera vez que hace falta.
 */

type TaffyModule = typeof Taffy;
let loading: Promise<TaffyModule> | undefined;

/** Carga Taffy (una sola vez) y devuelve un motor listo. */
export function loadLayoutEngine(): Promise<TaffyLayoutEngine> {
  loading ??= import('taffy-layout').then(async (module) => {
    await module.loadTaffy();
    return module;
  });
  return loading.then((module) => new TaffyLayoutEngine(module));
}

interface LayoutProps {
  readonly size?: { width: number; height: number };
  readonly visible?: boolean;
  readonly layout?: AutoLayout;
  readonly layoutChild?: LayoutChild;
  readonly minWidth?: number;
  readonly maxWidth?: number;
  readonly minHeight?: number;
  readonly maxHeight?: number;
}

type Axis = 'horizontal' | 'vertical';

/** Pista del formato como función de tamaño de Taffy (fr = minmax(auto, Nfr), como CSS). */
function track(value: GridTrack): Taffy.TrackSizingFunction {
  if (typeof value === 'number') return { min: value, max: value };
  if (value === 'auto') return { min: 'auto', max: 'auto' };
  return { min: 'auto', max: value as `${number}fr` };
}

export class TaffyLayoutEngine implements LayoutEngine {
  private readonly taffy: TaffyModule;

  constructor(taffy: TaffyModule) {
    this.taffy = taffy;
  }

  compute(doc: DocumentStore, frameId: NodeId): Map<NodeId, LayoutBox> {
    const t = this.taffy;
    const tree = new t.TaffyTree();
    const styles: Taffy.Style[] = [];
    const keys = new Map<NodeId, bigint>();

    /** ¿Hay algún hijo del marco que le dé un tamaño en ese eje, sin llenarlo? */
    const definesSize = (id: NodeId, axis: Axis) =>
      doc.childrenOf(id).some((child) => {
        const node = doc.get(child) as LayoutProps | undefined;
        return (
          node?.visible !== false &&
          !node?.layoutChild?.absolute &&
          node?.layoutChild?.[axis] !== 'fill'
        );
      });

    const build = (id: NodeId, parent: AutoLayout | undefined): bigint => {
      const node = doc.require(id) as LayoutProps;
      const style = new t.Style();
      styles.push(style);
      const layout = node.layout;
      // Un grupo, o una capa girada, ocupa su caja (como en Figma).
      const upright = isUpright(doc, id);
      const size = (upright || layout ? node.size : boxInParent(doc, id)) ?? {
        width: 0,
        height: 0,
      };
      const container = parent ? doc.parentOf(id) : undefined;
      /**
       * Llenar un marco que se ajusta a su contenido no tiene de dónde sacar el tamaño: en el eje
       * principal, nunca; en el otro, solo si un hermano se lo da. Si no, conserva el suyo.
       */
      const canFill = (axis: Axis) => {
        if (!parent || container === undefined || node.layoutChild?.absolute) return false;
        const outer = doc.get(container) as LayoutProps;
        const stretched = container !== frameId && outer.layoutChild?.[axis] === 'fill';
        if (parent.mode === 'grid' || parent.sizing[axis] !== 'hug' || stretched) return true;
        return parent.mode !== axis && definesSize(container, axis);
      };
      const sizing = (axis: Axis): 'fixed' | 'hug' | 'fill' => {
        const child = node.layoutChild?.[axis];
        if (parent && child === 'fill' && (upright || layout) && canFill(axis)) return 'fill';
        if (layout?.sizing[axis] === 'hug') return 'hug';
        return 'fixed';
      };
      const dimension = (axis: Axis): Taffy.Dimension =>
        sizing(axis) === 'fixed' ? (axis === 'horizontal' ? size.width : size.height) : 'auto';
      style.size = { width: dimension('horizontal'), height: dimension('vertical') };
      if (node.minWidth !== undefined) style.minWidth = node.minWidth;
      if (node.maxWidth !== undefined) style.maxWidth = node.maxWidth;
      if (node.minHeight !== undefined) style.minHeight = node.minHeight;
      if (node.maxHeight !== undefined) style.maxHeight = node.maxHeight;

      if (parent?.mode === 'grid') {
        const placement = (value: { start: number; span: number } | undefined) =>
          value
            ? { start: value.start, end: { span: value.span } }
            : { start: 'auto' as const, end: 'auto' as const };
        style.gridColumn = placement(
          node.layoutChild?.gridColumn,
        ) as Taffy.Line<Taffy.GridPlacement>;
        style.gridRow = placement(node.layoutChild?.gridRow) as Taffy.Line<Taffy.GridPlacement>;
        if (sizing('horizontal') === 'fill') style.justifySelf = t.AlignSelf.Stretch;
        if (sizing('vertical') === 'fill') style.alignSelf = t.AlignSelf.Stretch;
        if (node.layoutChild?.absolute) style.position = t.Position.Absolute;
      } else if (parent) {
        const main: Axis = parent.mode;
        const cross: Axis = main === 'horizontal' ? 'vertical' : 'horizontal';
        if (sizing(main) === 'fill') {
          style.flexGrow = 1;
          style.flexShrink = 1;
          style.flexBasis = 0;
        } else {
          style.flexShrink = 0;
        }
        if (sizing(cross) === 'fill') style.alignSelf = t.AlignSelf.Stretch;
        if (node.layoutChild?.absolute) style.position = t.Position.Absolute;
      }

      const children = layout
        ? doc
            .childrenOf(id)
            .filter((child) => (doc.get(child) as LayoutProps | undefined)?.visible !== false)
        : [];
      if (!layout) {
        const leaf = tree.newLeaf(style);
        keys.set(id, leaf);
        return leaf;
      }
      if (layout.mode === 'grid') {
        style.display = t.Display.Grid;
        style.gridTemplateColumns = layout.columns.map(track);
        style.gridTemplateRows = layout.rows.map(track);
        style.gridAutoRows = [track('auto')];
        style.gap = { width: layout.gap, height: layout.counterGap };
        style.padding = { ...layout.padding };
        // Dónde queda en su celda lo que no la llena.
        style.justifyItems = {
          start: t.AlignItems.Start,
          center: t.AlignItems.Center,
          end: t.AlignItems.End,
          'space-between': t.AlignItems.Start,
        }[layout.primaryAlign];
        style.alignItems = {
          start: t.AlignItems.Start,
          center: t.AlignItems.Center,
          end: t.AlignItems.End,
        }[layout.counterAlign];
        const grid = tree.newWithChildren(
          style,
          children.map((child) => build(child, layout)),
        );
        keys.set(id, grid);
        return grid;
      }
      style.display = t.Display.Flex;
      style.flexDirection =
        layout.mode === 'horizontal' ? t.FlexDirection.Row : t.FlexDirection.Column;
      style.flexWrap = layout.wrap ? t.FlexWrap.Wrap : t.FlexWrap.NoWrap;
      const crossGap = layout.wrap ? layout.counterGap : 0;
      style.gap =
        layout.mode === 'horizontal'
          ? { width: layout.gap, height: crossGap }
          : { width: crossGap, height: layout.gap };
      style.padding = { ...layout.padding };
      style.justifyContent = {
        start: t.JustifyContent.FlexStart,
        center: t.JustifyContent.Center,
        end: t.JustifyContent.FlexEnd,
        'space-between': t.JustifyContent.SpaceBetween,
      }[layout.primaryAlign];
      style.alignItems = {
        start: t.AlignItems.FlexStart,
        center: t.AlignItems.Center,
        end: t.AlignItems.FlexEnd,
      }[layout.counterAlign];
      style.alignContent = t.AlignContent.FlexStart;
      const flex = tree.newWithChildren(
        style,
        children.map((child) => build(child, layout)),
      );
      keys.set(id, flex);
      return flex;
    };

    try {
      const root = build(frameId, undefined);
      tree.computeLayout(root, { width: 'max-content', height: 'max-content' });
      const result = new Map<NodeId, LayoutBox>();
      for (const [id, key] of keys) {
        const box = tree.getLayout(key);
        result.set(id, { x: box.x, y: box.y, width: box.width, height: box.height });
        box.free();
      }
      return result;
    } finally {
      for (const style of styles) style.free();
      tree.free();
    }
  }
}
