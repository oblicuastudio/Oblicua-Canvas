import type { TextStyle } from '@oblik/format';
import type { NodeId } from '../model/patch';
import { defineCommand } from '../session/command';

export interface SetTextStyleArgs {
  /** Por defecto, la selección. Lo que no es texto se ignora. */
  ids?: readonly NodeId[];
  /** Campos del estilo a cambiar; los demás quedan como están en cada texto. */
  patch: Partial<TextStyle>;
  /** Para fundir cambios seguidos de un mismo control en un solo paso del historial. */
  mergeKey?: string;
}

/**
 * Cambia campos del estilo de uno o varios textos, conservando el resto de cada uno (con
 * varios textos, la fuente puede ser distinta y el tamaño no). Los textos automáticos se
 * vuelven a medir en el mismo paso (ver `TextMeasurer`).
 */
export const setTextStyle = defineCommand<SetTextStyleArgs>({
  id: 'text.style',
  run(ctx, args) {
    for (const id of args.ids ?? ctx.selection) {
      const node = ctx.doc.get(id);
      if (node?.type !== 'text') continue;
      ctx.tx.set(id, 'style', { ...node.style, ...args.patch });
    }
  },
  mergeKey: (args) => args.mergeKey,
});
