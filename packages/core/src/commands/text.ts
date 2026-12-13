import type { NodePropsOf, TextStyle, TextStyleOverride } from '@oblicua-canvas/format';
import { ModelError } from '../model/errors';
import type { NodeId } from '../model/patch';
import type { DocumentStore } from '../model/store';
import { defineCommand } from '../session/command';
import { type ListKind, MAX_INDENT, paragraphStyleRange, paragraphsTouching } from '../text/lists';
import { applyRangeStyle, OVERRIDE_KEYS, spliceText, withoutKeys } from '../text/runs';

export interface SetTextStyleArgs {
  /** Por defecto, la selección. Lo que no es texto se ignora. */
  ids?: readonly NodeId[];
  /** Campos del estilo a cambiar; los demás quedan como están en cada texto. */
  patch: Partial<TextStyle>;
  /** Para fundir cambios seguidos de un mismo control en un solo paso del historial. */
  mergeKey?: string;
}

/**
 * Cambia campos del estilo de uno o varios textos completos, conservando el resto de cada
 * uno. Como en Figma, cambiar un campo para todo el texto lo quita de los tramos que lo
 * tenían distinto. Los textos automáticos se vuelven a medir en el mismo paso.
 */
export const setTextStyle = defineCommand<SetTextStyleArgs>({
  id: 'text.style',
  run(ctx, args) {
    const keys = Object.keys(args.patch);
    for (const id of args.ids ?? ctx.selection) {
      const node = ctx.doc.get(id);
      if (node?.type !== 'text') continue;
      ctx.tx.set(id, 'style', withoutEmptyLink({ ...node.style, ...args.patch }));
      if (node.styleRuns.length > 0) ctx.tx.set(id, 'styleRuns', withoutKeys(node.styleRuns, keys));
    }
  },
  mergeKey: (args) => args.mergeKey,
});

/** Un vínculo vacío es "sin vínculo": no se guarda. */
function withoutEmptyLink(style: TextStyle): TextStyle {
  if (style.link !== '') return style;
  const { link: _link, ...rest } = style;
  return rest;
}

function requireText(doc: DocumentStore, id: NodeId): NodePropsOf<'text'> {
  const node = doc.get(id);
  if (node?.type !== 'text') throw new ModelError('not-found', `"${id}" no es un texto`);
  return node;
}

export interface ReplaceTextArgs {
  id: NodeId;
  /** Rango a reemplazar, en unidades UTF-16. Vacío (`start === end`) inserta. */
  start: number;
  end: number;
  text: string;
  /**
   * Estilo de lo escrito (el que se eligió con el cursor quieto). Sin él, el del carácter
   * anterior.
   */
  style?: TextStyleOverride;
  /** Escribir seguido se funde en un solo paso del historial. */
  mergeKey?: string;
}

/** Escribe, borra o reemplaza parte de un texto. */
export const replaceText = defineCommand<ReplaceTextArgs>({
  id: 'text.replace',
  run(ctx, args) {
    const node = requireText(ctx.doc, args.id);
    const next = spliceText(node, args.start, args.end, args.text, args.style);
    ctx.tx.set(args.id, 'characters', next.characters);
    ctx.tx.set(args.id, 'styleRuns', next.styleRuns);
  },
  mergeKey: (args) => args.mergeKey,
});

export interface SetTextRangeStyleArgs {
  id: NodeId;
  start: number;
  end: number;
  patch: TextStyleOverride;
  mergeKey?: string;
}

/**
 * Da estilo a una parte de un texto. Si el rango es todo el texto, el cambio va al estilo
 * del texto (así el documento queda simple, como en Figma).
 */
export const setTextRangeStyle = defineCommand<SetTextRangeStyleArgs>({
  id: 'text.rangeStyle',
  run(ctx, args) {
    const node = requireText(ctx.doc, args.id);
    const length = node.characters.length;
    const start = Math.max(0, Math.min(args.start, length));
    const end = Math.max(start, Math.min(args.end, length));
    if (start === 0 && end === length) {
      const { fills, ...style } = args.patch;
      const keys = Object.keys(args.patch);
      if (Object.keys(style).length > 0) {
        ctx.tx.set(args.id, 'style', withoutEmptyLink({ ...node.style, ...style } as TextStyle));
      }
      if (fills) ctx.tx.set(args.id, 'fills', fills);
      ctx.tx.set(args.id, 'styleRuns', withoutKeys(node.styleRuns, keys));
      return;
    }
    if (end <= start) return;
    ctx.tx.set(args.id, 'styleRuns', applyRangeStyle(node, start, end, args.patch));
  },
  mergeKey: (args) => args.mergeKey,
});

export interface SetParagraphListArgs {
  id: NodeId;
  /** Lo seleccionado: cambian los párrafos que toca (con el cursor quieto, el suyo). */
  start: number;
  end: number;
  /** Lista nueva para esos párrafos. */
  list?: ListKind;
  /** Sube (1) o baja (-1) la sangría de cada uno. */
  indentBy?: number;
}

/**
 * Pone o saca una lista y cambia la sangría de los párrafos tocados (ADR 0069). La lista va en
 * todos los caracteres del párrafo (con su salto de línea), así sigue al editar.
 */
export const setParagraphList = defineCommand<SetParagraphListArgs>({
  id: 'text.paragraphList',
  run(ctx, args) {
    const node = requireText(ctx.doc, args.id);
    let runs = node.styleRuns;
    let changed = false;
    for (const paragraph of paragraphsTouching(node, args.start, args.end)) {
      const range = paragraphStyleRange(node.characters, paragraph);
      if (!range) continue;
      const list = args.list ?? paragraph.list;
      const indent = Math.max(0, Math.min(MAX_INDENT, paragraph.indent + (args.indentBy ?? 0)));
      if (list === paragraph.list && indent === paragraph.indent) continue;
      runs = applyRangeStyle({ ...node, styleRuns: runs }, range.start, range.end, {
        list,
        indent,
      });
      changed = true;
    }
    if (changed) ctx.tx.set(args.id, 'styleRuns', runs);
  },
});

/** Campos que se pueden dar por tramo (para validar lo que llega del panel). */
export const TEXT_OVERRIDE_KEYS = OVERRIDE_KEYS;
