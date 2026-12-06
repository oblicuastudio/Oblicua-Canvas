import { deleteNodes, type Session } from '@oblik/core';
import { useEffect } from 'react';
import { TOOLS, type ToolId, useToolStore } from './tools';

type KeyInfo = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/** Herramienta que corresponde a una tecla, o `undefined` si la tecla no es un atajo. */
export function toolForKey(event: KeyInfo): ToolId | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
  const key = event.key.toUpperCase();
  return TOOLS.find((tool) => tool.shortcut === key)?.id;
}

const TEXT_INPUT_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** Elementos que usan las letras para sí mismos (búsqueda por tipeo en listas y menús). */
const TYPEAHEAD_SELECTOR = '[role="listbox"], [role="menu"], [role="combobox"], [role="dialog"]';

/** Indica si una tecla dirigida a este elemento debe ignorarse como atajo global. */
export function shouldIgnoreShortcut(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest(`${TEXT_INPUT_SELECTOR}, ${TYPEAHEAD_SELECTOR}`) !== null;
}

export type EditAction = 'undo' | 'redo' | 'delete' | 'deselect';

/** Acción de edición de una combinación de teclas (Ctrl o ⌘ según el sistema). */
export function editActionForKey(
  event: KeyInfo & Pick<KeyboardEvent, 'shiftKey'>,
): EditAction | undefined {
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && !event.altKey && key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (command && !event.altKey && key === 'y') return 'redo';
  if (!command && !event.altKey && (event.key === 'Delete' || event.key === 'Backspace')) {
    return 'delete';
  }
  if (event.key === 'Escape') return 'deselect';
  return undefined;
}

/** Deshacer (Ctrl+Z), rehacer (Ctrl+Mayús+Z o Ctrl+Y), eliminar (Supr) y quitar la selección (Esc). */
export function useEditShortcuts(session: Session | undefined): void {
  useEffect(() => {
    if (!session) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || shouldIgnoreShortcut(event.target) || !session) return;
      const action = editActionForKey(event);
      if (!action || session.gestureActive) return;
      event.preventDefault();
      if (action === 'undo') session.undo();
      else if (action === 'redo') session.redo();
      else if (action === 'deselect') session.clearSelection();
      else if (session.selection.length > 0) session.execute(deleteNodes, undefined);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);
}

/** Activa herramientas con una sola tecla (V, F, R, O, P, T, H). */
export function useToolShortcuts(): void {
  const setActive = useToolStore((state) => state.setActive);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || shouldIgnoreShortcut(event.target)) return;
      const tool = toolForKey(event);
      if (!tool) return;
      event.preventDefault();
      setActive(tool);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActive]);
}
