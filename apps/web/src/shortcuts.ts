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
