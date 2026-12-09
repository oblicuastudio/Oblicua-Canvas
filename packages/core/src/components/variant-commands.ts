import {
  type ComponentPropertyDefinition,
  cloneJson,
  type SceneNodeType,
} from '@oblicua-canvas/format';
import { sceneTargets } from '../commands/helpers';
import { type Matrix, multiply, translation } from '../geometry/matrix';
import { type Rect, transformRect, unionRects } from '../geometry/rect';
import { ModelError } from '../model/errors';
import type { NodeId } from '../model/patch';
import { type DocumentStore, transformOf } from '../model/store';
import type { CreateInput, Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { applyPropertyValues, isInstanceCopy, swapKeepingOverrides } from './instances';
import {
  findVariant,
  formatVariantName,
  parseVariantName,
  propertyOwnerOf,
  variantProperties,
  variantSetOf,
} from './variants';

/** Margen y borde de un conjunto de variantes (el violeta punteado de Figma). */
const SET_PADDING = 20;
const SET_STROKE = { type: 'solid' as const, color: { r: 0.592, g: 0.278, b: 1, a: 1 } };

export interface CombineAsVariantsArgs {
  ids?: readonly NodeId[];
  /** Nombre del conjunto ("Botón"). */
  name: string;
  /** Nombre de la propiedad para las variantes que no tienen ("Propiedad 1"). */
  propertyName: string;
}

/**
 * Combinar como variantes (como Figma): los componentes elegidos (del mismo contenedor) pasan
 * a un conjunto nuevo con margen y borde violeta. Los que no tienen valores en el nombre toman
 * "Propiedad 1=<su nombre>". Las propiedades de los componentes pasan al conjunto.
 */
export const combineAsVariants = defineCommand<CombineAsVariantsArgs, NodeId>({
  id: 'variants.combine',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const ids = sceneTargets(doc, args.ids ?? ctx.selection);
    const [first] = ids;
    if (first === undefined || ids.some((id) => doc.get(id)?.type !== 'component')) {
      throw new ModelError('invalid-operation', 'Solo se combinan componentes');
    }
    const parent = doc.parentOf(first) as NodeId;
    if (ids.some((id) => doc.parentOf(id) !== parent)) {
      throw new ModelError('invalid-operation', 'Los componentes tienen que estar juntos');
    }
    const boxes = ids
      .map((id) => boxInParent(doc, id))
      .filter((box): box is Rect => box !== undefined);
    const bounds = unionRects(boxes) ?? { x: 0, y: 0, width: 0, height: 0 };
    const x = bounds.x - SET_PADDING;
    const y = bounds.y - SET_PADDING;
    let definitions: Record<string, ComponentPropertyDefinition> = {};
    for (const id of ids) {
      const node = doc.get(id);
      if (node?.type === 'component') definitions = { ...definitions, ...node.propertyDefinitions };
    }
    const set = tx.create(
      'componentSet',
      {
        name: args.name,
        transform: [1, 0, 0, 1, x, y],
        size: { width: bounds.width + SET_PADDING * 2, height: bounds.height + SET_PADDING * 2 },
        fills: [],
        strokes: [SET_STROKE],
        strokeDashes: [10, 5],
        strokeAlign: 'inside',
        cornerRadius: 5,
        clipsContent: false,
        propertyDefinitions: definitions,
      },
      parent,
      Math.max(...ids.map((id) => doc.indexOf(id))) + 1,
    );
    const shift = translation(-x, -y);
    ids.forEach((id, i) => {
      const node = doc.require(id);
      tx.move(id, set, i);
      tx.set(id, 'transform', multiply(shift, transformOf(node) as Matrix));
      if (Object.keys(parseVariantName(node.name)).length === 0) {
        tx.set(id, 'name', formatVariantName({ [args.propertyName]: node.name || `${i + 1}` }));
      }
      if (node.type === 'component' && Object.keys(node.propertyDefinitions).length > 0) {
        tx.set(id, 'propertyDefinitions', {});
      }
    });
    ctx.select([set]);
    return set;
  },
});

export interface AddVariantArgs {
  /** El conjunto, o una de sus variantes (por defecto, lo elegido). */
  id?: NodeId;
  /** Valor para la variante nueva de la primera propiedad ("Variante 2"). */
  value: string;
}

/**
 * Agregar variante (el "+" de Figma): copia la última variante del conjunto como un componente
 * nuevo debajo de ella, con otro valor en la primera propiedad, y agranda el conjunto.
 */
export const addVariant = defineCommand<AddVariantArgs, NodeId>({
  id: 'variants.add',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const target = args.id ?? ctx.selection[0];
    if (target === undefined) throw new ModelError('invalid-operation', 'No hay nada elegido');
    const set = doc.get(target)?.type === 'componentSet' ? target : variantSetOf(doc, target);
    if (set === undefined)
      throw new ModelError('invalid-operation', 'No es un conjunto de variantes');
    const variants = doc.childrenOf(set).filter((id) => doc.get(id)?.type === 'component');
    const last = variants.at(-1);
    if (last === undefined) throw new ModelError('invalid-operation', 'El conjunto está vacío');
    const source = doc.require(last);
    const box = doc.localBounds(last) ?? { x: 0, y: 0, width: 0, height: 0 };
    const transform = transformOf(source) as Matrix;
    const copy = copyTree(tx, last, set, doc.indexOf(last) + 1);
    tx.set(copy, 'transform', multiply(translation(0, box.height + SET_PADDING), transform));
    const values = parseVariantName(source.name);
    const [property] = Object.keys(values);
    tx.set(
      copy,
      'name',
      formatVariantName(
        property ? { ...values, [property]: args.value } : { Propiedad: args.value },
      ),
    );
    const setNode = doc.require(set);
    if ('size' in setNode) {
      tx.set(set, 'size', {
        width: setNode.size.width,
        height: setNode.size.height + box.height + SET_PADDING,
      });
    }
    ctx.select([copy]);
    return copy;
  },
});

export interface SetInstancePropertyArgs {
  id: NodeId;
  name: string;
  value: string | boolean;
}

/**
 * Cambia una propiedad de una instancia: una de variante la pasa a la variante que coincide
 * (conservando sus cambios); una booleana, de texto o de intercambio, su valor.
 */
export const setInstanceProperty = defineCommand<SetInstancePropertyArgs>({
  id: 'variants.setProperty',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const node = doc.get(args.id);
    if (node?.type !== 'instance' || isInstanceCopy(node)) {
      throw new ModelError('invalid-operation', 'No es una instancia');
    }
    const set = variantSetOf(doc, node.componentId);
    if (set !== undefined && typeof args.value === 'string') {
      const properties = variantProperties(doc, set);
      if (properties.has(args.name)) {
        const current = parseVariantName(doc.get(node.componentId)?.name ?? '');
        const variant = findVariant(doc, set, { ...current, [args.name]: args.value });
        if (variant !== undefined && variant !== node.componentId) {
          swapKeepingOverrides(tx, args.id, variant);
        }
        return;
      }
    }
    tx.set(args.id, 'propertyValues', { ...(node.propertyValues ?? {}), [args.name]: args.value });
    applyPropertyValues(tx, args.id);
  },
});

export interface ComponentPropertyArgs {
  /** El componente (o una variante, o el conjunto) dueño de la propiedad. */
  componentId: NodeId;
  name: string;
  /** Sin definición, la propiedad se borra (y se desvinculan sus capas). */
  definition?: ComponentPropertyDefinition;
  /** Al renombrar: el nombre anterior (se mantienen los vínculos). */
  previousName?: string;
}

/** Agrega, cambia, renombra o borra una propiedad de componente. */
export const setComponentProperty = defineCommand<ComponentPropertyArgs>({
  id: 'variants.defineProperty',
  run(ctx, args) {
    const { doc, tx } = ctx;
    const owner =
      doc.get(args.componentId)?.type === 'componentSet'
        ? args.componentId
        : propertyOwnerOf(doc, args.componentId);
    const node = doc.get(owner);
    if (node?.type !== 'component' && node?.type !== 'componentSet') {
      throw new ModelError('invalid-operation', 'No es un componente');
    }
    const definitions = { ...node.propertyDefinitions };
    const previous = args.previousName ?? args.name;
    delete definitions[previous];
    if (args.definition) definitions[args.name] = args.definition;
    tx.set(owner, 'propertyDefinitions', definitions);
    // Los vínculos de las capas siguen el nombre nuevo, o se sueltan si se borró.
    for (const id of doc.descendants(owner)) {
      const props = doc.get(id) as { propertyRefs?: Record<string, string | undefined> };
      const refs = props.propertyRefs;
      if (!refs || isInstanceCopy(doc.get(id))) continue;
      const next: Record<string, string> = {};
      let changed = false;
      for (const [key, value] of Object.entries(refs)) {
        if (value === undefined) continue;
        if (value !== previous) next[key] = value;
        else {
          changed = true;
          if (args.definition) next[key] = args.name;
        }
      }
      if (changed) tx.set(id, 'propertyRefs', next);
    }
  },
});

export interface BindPropertyArgs {
  ids?: readonly NodeId[];
  /** Qué propiedad de la capa: visibilidad, texto o el componente de una instancia anidada. */
  key: 'visible' | 'characters' | 'componentId';
  /** Nombre de la propiedad de componente; vacío para desvincular. */
  name: string;
}

/** Vincula (o desvincula) una propiedad de capas dentro de un componente a una de componente. */
export const bindComponentProperty = defineCommand<BindPropertyArgs>({
  id: 'variants.bind',
  run(ctx, args) {
    const { doc, tx } = ctx;
    for (const id of sceneTargets(doc, args.ids ?? ctx.selection)) {
      if (isInstanceCopy(doc.get(id))) continue;
      const props = doc.get(id) as { propertyRefs?: Record<string, string | undefined> };
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(props.propertyRefs ?? {})) {
        if (value !== undefined && key !== args.key) next[key] = value;
      }
      if (args.name) next[args.key] = args.name;
      tx.set(id, 'propertyRefs', next);
    }
  },
});

// ── Internos ───────────────────────────────────────────────────────────────────

/** Copia un subárbol tal cual (los componentes siguen siendo componentes), con ids nuevos. */
function copyTree(tx: Transaction, sourceId: NodeId, parent: NodeId, index: number): NodeId {
  const { id: _id, ...props } = tx.doc.require(sourceId);
  const copy = tx.create(
    props.type as SceneNodeType,
    cloneJson(props) as CreateInput<SceneNodeType>,
    parent,
    index,
  );
  for (const [i, child] of tx.doc.childrenOf(sourceId).entries()) copyTree(tx, child, copy, i);
  return copy;
}

function boxInParent(doc: DocumentStore, id: NodeId): Rect | undefined {
  const local = doc.localBounds(id);
  const transform = transformOf(doc.require(id));
  return local && transform ? transformRect(transform, local) : undefined;
}
