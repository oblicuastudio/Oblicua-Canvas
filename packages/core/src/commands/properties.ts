import { cloneJson, jsonEqual } from '@oblicua-canvas/format';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import type { Transaction } from '../model/transaction';
import { defineCommand } from '../session/command';

/**
 * Copiar y pegar propiedades (ADR 0049), como Ctrl/⌘+Alt+C y Ctrl/⌘+Alt+V de Figma: lleva el
 * aspecto de una capa a otras sin tocar su forma, su posición ni su contenido.
 */

/** Propiedades que se copian, si la capa de origen las tiene. */
export const COPYABLE_PROPERTIES = [
  'fills',
  'strokes',
  'strokeWeight',
  'strokeAlign',
  'strokeDashes',
  'strokeCap',
  'strokeJoin',
  'strokeMiterLimit',
  'effects',
  'opacity',
  'blendMode',
  'cornerRadius',
  'exportSettings',
] as const;

/** Estilos vinculados que viajan con sus propiedades. */
const STYLE_KEYS = ['fill', 'stroke', 'effect', 'text'] as const;

export interface CopiedProperties {
  /** Tipo de la capa de origen: el estilo de texto solo se pega en textos. */
  readonly sourceType: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly styleIds: Readonly<Record<string, string>>;
  readonly boundVariables: Readonly<Record<string, string>>;
}

type Props = Record<string, unknown>;

const rootKey = (binding: string) => binding.split('/')[0] ?? binding;

/** Toma las propiedades de una capa; `undefined` si no existe. */
export function copyProperties(doc: DocumentStore, id: NodeId): CopiedProperties | undefined {
  const node = doc.get(id) as Props | undefined;
  if (!node) return undefined;
  const props: Props = {};
  for (const key of COPYABLE_PROPERTIES) {
    if (key in node && node[key] !== undefined) props[key] = cloneJson(node[key] as never);
  }
  if (node.type === 'text' && node.style !== undefined) {
    props.style = cloneJson(node.style as never);
  }
  const styleIds: Record<string, string> = {};
  const sourceStyles = (node.styleIds ?? {}) as Record<string, string | undefined>;
  for (const key of STYLE_KEYS) {
    const value = sourceStyles[key];
    if (value !== undefined) styleIds[key] = value;
  }
  const boundVariables: Record<string, string> = {};
  for (const [binding, variable] of Object.entries(
    (node.boundVariables ?? {}) as Record<string, string>,
  )) {
    if (rootKey(binding) in props) boundVariables[binding] = variable;
  }
  return { sourceType: String(node.type), props, styleIds, boundVariables };
}

export interface PastePropertiesArgs {
  ids?: readonly NodeId[];
  properties: CopiedProperties;
}

/**
 * Pega en cada capa las propiedades que su tipo admite: un rectángulo no recibe el estilo de
 * texto y un grupo no recibe rellenos. Reemplaza los estilos y las variables vinculadas a esas
 * propiedades. Es un solo paso del historial.
 */
export const pasteProperties = defineCommand<PastePropertiesArgs>({
  id: 'nodes.paste-properties',
  run(ctx, args) {
    const { properties } = args;
    for (const id of args.ids ?? ctx.selection) {
      const node = ctx.doc.get(id) as Props | undefined;
      if (!node) continue;
      const pasted = new Set<string>();
      for (const [key, value] of Object.entries(properties.props)) {
        if (key === 'style' && node.type !== 'text') continue;
        if (!(key in node)) continue;
        ctx.tx.set(id, key, cloneJson(value as never));
        pasted.add(key);
      }
      if (pasted.size === 0) continue;

      // Estilos: se quitan los de las propiedades pegadas y se ponen los del origen.
      const styleFor: Record<(typeof STYLE_KEYS)[number], string> = {
        fill: 'fills',
        stroke: 'strokes',
        effect: 'effects',
        text: 'style',
      };
      const styles = { ...((node.styleIds ?? {}) as Record<string, string>) };
      for (const key of STYLE_KEYS) {
        if (!pasted.has(styleFor[key])) continue;
        const value = properties.styleIds[key];
        if (value === undefined) delete styles[key];
        else styles[key] = value;
      }
      setIfChanged(ctx.tx, id, node, 'styleIds', styles);

      const bindings = { ...((node.boundVariables ?? {}) as Record<string, string>) };
      for (const binding of Object.keys(bindings)) {
        if (pasted.has(rootKey(binding))) delete bindings[binding];
      }
      for (const [binding, variable] of Object.entries(properties.boundVariables)) {
        if (pasted.has(rootKey(binding))) bindings[binding] = variable;
      }
      setIfChanged(ctx.tx, id, node, 'boundVariables', bindings);
    }
  },
});

/** Escribe un registro (o lo quita si queda vacío) solo si cambió. */
function setIfChanged(
  tx: Transaction,
  id: NodeId,
  node: Props,
  key: string,
  value: Record<string, string>,
): void {
  const next = Object.keys(value).length > 0 ? value : undefined;
  const current = node[key] as Record<string, string> | undefined;
  const empty = current === undefined || Object.keys(current).length === 0;
  if (next === undefined ? empty : current !== undefined && jsonEqual(current, next)) return;
  tx.set(id, key, next);
}
