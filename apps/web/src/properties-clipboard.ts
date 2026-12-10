import { msg } from '@lingui/core/macro';
import {
  type CopiedProperties,
  copyProperties,
  ModelError,
  pasteProperties,
  type Session,
} from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import { pushToast } from './plugins/store';

/**
 * Portapapeles de propiedades (ADR 0049): Ctrl/⌘+Alt+C guarda el aspecto de la primera capa
 * elegida y Ctrl/⌘+Alt+V lo pega en la selección, como en Figma. Vive en memoria: no pisa el
 * portapapeles del sistema, que sigue teniendo las capas copiadas.
 */
let copied: CopiedProperties | undefined;

export function hasCopiedProperties(): boolean {
  return copied !== undefined;
}

export function copySelectionProperties(session: Session): void {
  const first = session.selection[0];
  if (first === undefined) return;
  copied = copyProperties(session.doc, first);
  if (copied) pushToast(i18n._(msg`Propiedades copiadas`));
}

export function pasteSelectionProperties(session: Session): void {
  if (!copied || session.selection.length === 0) return;
  try {
    session.execute(pasteProperties, { properties: copied });
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
  }
}
