import {
  cloneJson,
  type Style,
  type Variable,
  type VariableCollection,
  type VariableValue,
} from '@oblicua-canvas/format';
import { sceneTargets } from '../commands/helpers';
import { ModelError } from '../model/errors';
import type { NodeId } from '../model/patch';
import type { Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';
import { collectionsOf, stylesOf, variablesOf } from './tokens';

/** Comandos de variables y estilos (H15). Todo se guarda en la raíz del documento. */

function setCollections(tx: Transaction, list: readonly VariableCollection[]): void {
  tx.set(tx.doc.rootId, 'variableCollections', cloneJson(list));
}
function setVariables(tx: Transaction, list: readonly Variable[]): void {
  tx.set(tx.doc.rootId, 'variables', cloneJson(list));
}
function setStyles(tx: Transaction, list: readonly Style[]): void {
  tx.set(tx.doc.rootId, 'styles', cloneJson(list));
}

// ── Colecciones y modos ────────────────────────────────────────────────────────

export interface CreateCollectionArgs {
  name: string;
  /** Nombre del primer modo ("Modo 1"). */
  modeName: string;
}

export const createCollection = defineCommand<CreateCollectionArgs, string>({
  id: 'variables.createCollection',
  run(ctx, args) {
    const id = ctx.tx.newId();
    const mode = ctx.tx.newId();
    setCollections(ctx.tx, [
      ...collectionsOf(ctx.doc),
      { id, name: args.name, modes: [{ id: mode, name: args.modeName }], defaultModeId: mode },
    ]);
    return id;
  },
});

export interface UpdateCollectionArgs {
  collectionId: string;
  name?: string;
  /** Agregar un modo con este nombre (copia los valores del modo por defecto). */
  addMode?: string;
  /** Renombrar un modo. */
  renameMode?: { modeId: string; name: string };
  /** Quitar un modo (no el último). */
  removeMode?: string;
  /** Borrar la colección con sus variables. */
  remove?: boolean;
}

export const updateCollection = defineCommand<UpdateCollectionArgs, string | undefined>({
  id: 'variables.updateCollection',
  run(ctx, args) {
    const { tx, doc } = ctx;
    const collections = collectionsOf(doc);
    const collection = collections.find((item) => item.id === args.collectionId);
    if (!collection) throw new ModelError('not-found', 'No existe la colección');
    if (args.remove) {
      setCollections(
        tx,
        collections.filter((item) => item !== collection),
      );
      setVariables(
        tx,
        variablesOf(doc).filter((variable) => variable.collectionId !== collection.id),
      );
      return undefined;
    }
    let next: VariableCollection = { ...collection, ...(args.name ? { name: args.name } : {}) };
    let added: string | undefined;
    let variables = variablesOf(doc);
    if (args.addMode) {
      added = tx.newId();
      const mode = added;
      next = { ...next, modes: [...next.modes, { id: mode, name: args.addMode }] };
      variables = variables.map((variable) =>
        variable.collectionId === collection.id
          ? {
              ...variable,
              valuesByMode: {
                ...variable.valuesByMode,
                [mode]: cloneJson(variable.valuesByMode[collection.defaultModeId] as VariableValue),
              },
            }
          : variable,
      );
    }
    if (args.renameMode) {
      const { modeId, name } = args.renameMode;
      next = {
        ...next,
        modes: next.modes.map((mode) => (mode.id === modeId ? { ...mode, name } : mode)),
      };
    }
    if (args.removeMode) {
      if (next.modes.length <= 1) {
        throw new ModelError('invalid-operation', 'Una colección tiene al menos un modo');
      }
      const removed = args.removeMode;
      const modes = next.modes.filter((mode) => mode.id !== removed);
      next = {
        ...next,
        modes,
        defaultModeId:
          next.defaultModeId === removed
            ? (modes[0]?.id ?? next.defaultModeId)
            : next.defaultModeId,
      };
      variables = variables.map((variable) => {
        if (variable.collectionId !== collection.id) return variable;
        const { [removed]: _gone, ...rest } = variable.valuesByMode;
        return { ...variable, valuesByMode: rest };
      });
    }
    setCollections(
      tx,
      collections.map((item) => (item === collection ? next : item)),
    );
    if (variables !== variablesOf(doc)) setVariables(tx, variables);
    return added ?? collection.id;
  },
});

// ── Variables ──────────────────────────────────────────────────────────────────

export interface CreateVariableArgs {
  collectionId: string;
  name: string;
  type: Variable['type'];
  /** Valor para todos los modos. */
  value: VariableValue;
}

export const createVariable = defineCommand<CreateVariableArgs, string>({
  id: 'variables.create',
  run(ctx, args) {
    const collection = collectionsOf(ctx.doc).find((item) => item.id === args.collectionId);
    if (!collection) throw new ModelError('not-found', 'No existe la colección');
    const id = ctx.tx.newId();
    const valuesByMode = Object.fromEntries(
      collection.modes.map((mode) => [mode.id, cloneJson(args.value)]),
    );
    setVariables(ctx.tx, [
      ...variablesOf(ctx.doc),
      {
        id,
        name: args.name,
        collectionId: args.collectionId,
        type: args.type,
        valuesByMode,
        description: '',
      },
    ]);
    return id;
  },
});

export interface UpdateVariableArgs {
  variableId: string;
  name?: string;
  /** Valor en un modo (o un alias `{ alias: id }`). */
  value?: { modeId: string; value: VariableValue };
  /** Borrar la variable: lo vinculado conserva el último valor y se desvincula. */
  remove?: boolean;
}

export const updateVariable = defineCommand<UpdateVariableArgs>({
  id: 'variables.update',
  run(ctx, args) {
    const { tx, doc } = ctx;
    const variables = variablesOf(doc);
    const variable = variables.find((item) => item.id === args.variableId);
    if (!variable) throw new ModelError('not-found', 'No existe la variable');
    if (args.remove) {
      setVariables(
        tx,
        variables.filter((item) => item !== variable),
      );
      for (const id of doc.ids()) {
        const node = doc.get(id) as { boundVariables?: Record<string, string> } | undefined;
        const bindings = node?.boundVariables;
        if (!bindings || !Object.values(bindings).includes(variable.id)) continue;
        tx.set(
          id,
          'boundVariables',
          Object.fromEntries(Object.entries(bindings).filter(([, value]) => value !== variable.id)),
        );
      }
      return;
    }
    if (args.value?.value !== undefined && typeof args.value.value === 'object') {
      const target = args.value.value;
      if ('alias' in target && aliasLoops(variables, variable.id, target.alias)) {
        throw new ModelError('invalid-operation', 'Ese alias haría un ciclo');
      }
    }
    const next: Variable = {
      ...variable,
      ...(args.name ? { name: args.name } : {}),
      ...(args.value
        ? {
            valuesByMode: {
              ...variable.valuesByMode,
              [args.value.modeId]: cloneJson(args.value.value),
            },
          }
        : {}),
    };
    setVariables(
      tx,
      variables.map((item) => (item === variable ? next : item)),
    );
  },
});

function aliasLoops(variables: readonly Variable[], from: string, to: string): boolean {
  const seen = new Set<string>([from]);
  let current: string | undefined = to;
  while (current !== undefined) {
    if (seen.has(current)) return true;
    seen.add(current);
    const variable = variables.find((item) => item.id === current);
    current = undefined;
    for (const value of Object.values(variable?.valuesByMode ?? {})) {
      if (typeof value === 'object' && value !== null && 'alias' in value) {
        current = value.alias;
        break;
      }
    }
  }
  return false;
}

export interface BindVariableArgs {
  ids?: readonly NodeId[];
  /** "fills/0", "strokes/0", "opacity", "cornerRadius", "strokeWeight", "width", "height"… */
  key: string;
  /** Vacío para desvincular. */
  variableId: string;
}

export const bindVariable = defineCommand<BindVariableArgs>({
  id: 'variables.bind',
  run(ctx, args) {
    const { tx, doc } = ctx;
    for (const id of sceneTargets(doc, args.ids ?? ctx.selection)) {
      const node = doc.get(id) as { boundVariables?: Record<string, string> } | undefined;
      const next: Record<string, string> = { ...(node?.boundVariables ?? {}) };
      if (args.variableId) next[args.key] = args.variableId;
      else delete next[args.key];
      tx.set(id, 'boundVariables', next);
    }
  },
});

export interface SetModeArgs {
  ids?: readonly NodeId[];
  collectionId: string;
  /** Vacío: vuelve al modo que hereda. */
  modeId: string;
}

export const setVariableMode = defineCommand<SetModeArgs>({
  id: 'variables.setMode',
  run(ctx, args) {
    const { tx, doc } = ctx;
    for (const id of sceneTargets(doc, args.ids ?? ctx.selection)) {
      const node = doc.get(id) as { variableModes?: Record<string, string> } | undefined;
      const next: Record<string, string> = { ...(node?.variableModes ?? {}) };
      if (args.modeId) next[args.collectionId] = args.modeId;
      else delete next[args.collectionId];
      tx.set(id, 'variableModes', next);
    }
  },
});

// ── Estilos ────────────────────────────────────────────────────────────────────

export type StyleKind = 'fill' | 'stroke' | 'effect' | 'text';

export interface CreateStyleArgs {
  /** De qué nodo sale el valor (el primero de la selección por defecto). */
  id?: NodeId;
  kind: StyleKind;
  name: string;
}

/** Crea un estilo con lo que tiene la capa y se lo aplica (como "+" en los estilos de Figma). */
export const createStyle = defineCommand<CreateStyleArgs, string>({
  id: 'styles.create',
  run(ctx, args) {
    const { tx, doc } = ctx;
    const source = args.id ?? ctx.selection[0];
    if (source === undefined) throw new ModelError('invalid-operation', 'No hay nada elegido');
    const node = doc.require(source) as Record<string, unknown>;
    const id = tx.newId();
    let style: Style;
    if (args.kind === 'fill' || args.kind === 'stroke') {
      const paints = node[args.kind === 'fill' ? 'fills' : 'strokes'];
      if (!Array.isArray(paints))
        throw new ModelError('invalid-operation', 'La capa no tiene pinturas');
      style = { id, name: args.name, type: 'paint', paints: cloneJson(paints) };
    } else if (args.kind === 'effect') {
      style = { id, name: args.name, type: 'effect', effects: cloneJson(node.effects as never[]) };
    } else {
      if (node.type !== 'text') throw new ModelError('invalid-operation', 'No es un texto');
      const { fontFamily, fontWeight, fontStyle, fontSize, lineHeight, letterSpacing } =
        node.style as Record<string, unknown>;
      style = {
        id,
        name: args.name,
        type: 'text',
        style: cloneJson({
          fontFamily,
          fontWeight,
          fontStyle,
          fontSize,
          lineHeight,
          letterSpacing,
        }) as never,
      };
    }
    setStyles(tx, [...stylesOf(doc), style]);
    const styleIds = { ...((node.styleIds as Record<string, string> | undefined) ?? {}) };
    styleIds[args.kind] = id;
    tx.set(source, 'styleIds', styleIds);
    return id;
  },
});

export interface ApplyStyleArgs {
  ids?: readonly NodeId[];
  kind: StyleKind;
  /** Vacío para desvincular (la capa conserva los valores). */
  styleId: string;
}

export const applyStyle = defineCommand<ApplyStyleArgs>({
  id: 'styles.apply',
  run(ctx, args) {
    const { tx, doc } = ctx;
    for (const id of sceneTargets(doc, args.ids ?? ctx.selection)) {
      const node = doc.get(id) as { styleIds?: Record<string, string> } | undefined;
      const next: Record<string, string> = { ...(node?.styleIds ?? {}) };
      if (args.styleId) next[args.kind] = args.styleId;
      else delete next[args.kind];
      tx.set(id, 'styleIds', next);
    }
  },
});

export interface UpdateStyleArgs {
  styleId: string;
  name?: string;
  /** Tomar de nuevo el valor de esta capa (y actualizar todas las que lo usan). */
  fromNode?: NodeId;
  remove?: boolean;
}

export const updateStyle = defineCommand<UpdateStyleArgs>({
  id: 'styles.update',
  run(ctx, args) {
    const { tx, doc } = ctx;
    const styles = stylesOf(doc);
    const style = styles.find((item) => item.id === args.styleId);
    if (!style) throw new ModelError('not-found', 'No existe el estilo');
    if (args.remove) {
      setStyles(
        tx,
        styles.filter((item) => item !== style),
      );
      for (const id of doc.ids()) {
        const node = doc.get(id) as { styleIds?: Record<string, string> } | undefined;
        const ids = node?.styleIds;
        if (!ids || !Object.values(ids).includes(style.id)) continue;
        tx.set(
          id,
          'styleIds',
          Object.fromEntries(Object.entries(ids).filter(([, value]) => value !== style.id)),
        );
      }
      return;
    }
    let next: Style = { ...style, ...(args.name ? { name: args.name } : {}) };
    if (args.fromNode !== undefined) {
      const node = doc.require(args.fromNode) as Record<string, unknown>;
      if (next.type === 'paint') {
        const kind =
          (node.styleIds as Record<string, string> | undefined)?.stroke === style.id
            ? 'strokes'
            : 'fills';
        next = { ...next, paints: cloneJson(node[kind] as never[]) };
      } else if (next.type === 'effect') {
        next = { ...next, effects: cloneJson(node.effects as never[]) };
      } else if (node.type === 'text') {
        const current = node.style as Record<string, unknown>;
        next = {
          ...next,
          style: cloneJson(
            Object.fromEntries(Object.keys(next.style).map((key) => [key, current[key]])),
          ) as never,
        };
      }
    }
    setStyles(
      tx,
      styles.map((item) => (item === style ? next : item)),
    );
  },
});
