import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { deleteNodes, duplicateNodes, type Session } from '@oblik/core';
import { useEffect } from 'react';
import type { CanvasController } from './canvas/controller';
import {
  ARROW_STEP,
  ARROW_STEP_LARGE,
  type ZoomAction,
  zoomActionForKey,
} from './canvas/navigation';
import { CREATION_TOOLS } from './nodes';
import { TOOLS, type ToolId, useToolStore } from './tools';

/**
 * Sistema de atajos (ADR 0021): una sola tabla dice qué hace cada combinación y la misma
 * tabla arma el diálogo "Atajos de teclado". Los atajos de una letra siguen el estándar de
 * la industria para no romper la memoria muscular.
 */

type KeyInfo = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;
type FullKeyInfo = KeyInfo & Pick<KeyboardEvent, 'shiftKey' | 'code'>;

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

export type EditAction = 'undo' | 'redo' | 'delete' | 'deselect' | 'duplicate' | 'select-all';

/** Acción de edición de una combinación de teclas (Ctrl o ⌘ según el sistema). */
export function editActionForKey(
  event: KeyInfo & Pick<KeyboardEvent, 'shiftKey'>,
): EditAction | undefined {
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && !event.altKey) {
    if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
    if (key === 'y') return 'redo';
    if (key === 'd' && !event.shiftKey) return 'duplicate';
    if (key === 'a' && !event.shiftKey) return 'select-all';
    return undefined;
  }
  if (!command && !event.altKey && (event.key === 'Delete' || event.key === 'Backspace')) {
    return 'delete';
  }
  if (event.key === 'Escape') return 'deselect';
  return undefined;
}

export type ShortcutAction =
  | { type: 'tool'; tool: ToolId }
  | { type: 'edit'; action: EditAction }
  | { type: 'zoom'; action: ZoomAction }
  | { type: 'arrow'; dx: -1 | 0 | 1; dy: -1 | 0 | 1; large: boolean }
  | { type: 'sibling'; direction: 1 | -1 }
  | { type: 'enter' }
  | { type: 'parent' }
  | { type: 'help' };

const ARROWS: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Qué hace una combinación de teclas, o `undefined` si no es un atajo. */
export function shortcutAction(event: FullKeyInfo): ShortcutAction | undefined {
  const command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey && (event.code === 'Slash' || event.key === '/')) {
    return { type: 'help' };
  }
  const zoom = zoomActionForKey(event);
  if (zoom) return { type: 'zoom', action: zoom };
  const edit = editActionForKey(event);
  if (edit) return { type: 'edit', action: edit };
  if (command || event.altKey) return undefined;
  const arrow = ARROWS[event.key];
  if (arrow) return { type: 'arrow', dx: arrow[0], dy: arrow[1], large: event.shiftKey };
  if (event.key === 'Tab') return { type: 'sibling', direction: event.shiftKey ? -1 : 1 };
  if (event.key === 'Enter') return event.shiftKey ? { type: 'parent' } : { type: 'enter' };
  if (event.shiftKey) return undefined;
  const tool = toolForKey(event);
  return tool ? { type: 'tool', tool } : undefined;
}

// ── Catálogo para el diálogo ──────────────────────────────────────────────────

/**
 * Teclas de un atajo. `mod` es Ctrl (⌘ en Mac); `shift`, `alt`, `space`, `enter`, `tab`,
 * `esc`, `delete` y `arrows` se muestran con su nombre en cada idioma.
 */
export type KeyToken =
  | 'mod'
  | 'shift'
  | 'alt'
  | 'space'
  | 'enter'
  | 'tab'
  | 'esc'
  | 'delete'
  | 'arrows'
  | 'drag'
  | 'click'
  | 'wheel'
  | (string & {});

export interface ShortcutEntry {
  label: MessageDescriptor;
  /** Combinaciones alternativas; cada una, una lista de teclas. */
  keys: readonly (readonly KeyToken[])[];
}

export interface ShortcutGroup {
  title: MessageDescriptor;
  entries: readonly ShortcutEntry[];
}

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: msg`Herramientas`,
    entries: TOOLS.map((tool) => ({ label: tool.label, keys: [[tool.shortcut]] })),
  },
  {
    title: msg`Selección`,
    entries: [
      { label: msg`Sumar o quitar de la selección`, keys: [['shift', 'click']] },
      { label: msg`Elegir dentro de grupos y marcos`, keys: [['mod', 'click']] },
      { label: msg`Entrar a un grupo o marco`, keys: [['click', 'click']] },
      { label: msg`Seleccionar todo`, keys: [['mod', 'A']] },
      { label: msg`Quitar la selección`, keys: [['esc']] },
      { label: msg`Capa siguiente o anterior`, keys: [['tab'], ['shift', 'tab']] },
      { label: msg`Seleccionar los hijos`, keys: [['enter']] },
      { label: msg`Seleccionar el contenedor`, keys: [['shift', 'enter']] },
    ],
  },
  {
    title: msg`Edición`,
    entries: [
      { label: msg`Deshacer`, keys: [['mod', 'Z']] },
      {
        label: msg`Rehacer`,
        keys: [
          ['mod', 'shift', 'Z'],
          ['mod', 'Y'],
        ],
      },
      {
        label: msg`Copiar, cortar y pegar`,
        keys: [
          ['mod', 'C'],
          ['mod', 'X'],
          ['mod', 'V'],
        ],
      },
      {
        label: msg`Duplicar`,
        keys: [
          ['mod', 'D'],
          ['alt', 'drag'],
        ],
      },
      { label: msg`Eliminar`, keys: [['delete']] },
      { label: msg`Empujar 1 px (10 px con Mayús)`, keys: [['arrows'], ['shift', 'arrows']] },
      { label: msg`Mover en un solo eje`, keys: [['shift', 'drag']] },
      { label: msg`Redimensionar en proporción`, keys: [['shift', 'drag']] },
      { label: msg`Redimensionar o crear desde el centro`, keys: [['alt', 'drag']] },
      { label: msg`Crear la forma en el centro de la vista`, keys: [['enter']] },
    ],
  },
  {
    title: msg`Vista`,
    entries: [
      {
        label: msg`Acercar y alejar`,
        keys: [
          ['mod', '+'],
          ['mod', '−'],
          ['mod', 'wheel'],
        ],
      },
      { label: msg`Zoom al 100 %`, keys: [['shift', '0']] },
      { label: msg`Ver todo`, keys: [['shift', '1']] },
      { label: msg`Ver la selección`, keys: [['shift', '2']] },
      { label: msg`Desplazar la vista`, keys: [['space', 'drag'], ['wheel'], ['arrows']] },
      { label: msg`Atajos de teclado`, keys: [['mod', '/']] },
    ],
  },
];

// ── Despacho ──────────────────────────────────────────────────────────────────

export interface ShortcutHandlers {
  session: Session | undefined;
  controller: () => CanvasController | undefined;
  openHelp: () => void;
}

/** Atiende todos los atajos de teclado del editor. */
export function useShortcuts({ session, controller, openHelp }: ShortcutHandlers): void {
  const setTool = useToolStore((state) => state.setActive);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || shouldIgnoreShortcut(event.target)) return;
      const action = shortcutAction(event);
      if (!action) return;
      if (run(action, event)) event.preventDefault();
    }

    /** Ejecuta la acción; devuelve `false` si en este contexto la tecla no es un atajo. */
    function run(action: ShortcutAction, event: KeyboardEvent): boolean {
      const canvas = controller();
      const onCanvas =
        event.target instanceof Element && event.target.classList.contains('editor__canvas');
      switch (action.type) {
        case 'help':
          openHelp();
          return true;
        case 'tool':
          if (!event.repeat) setTool(action.tool);
          return true;
        case 'zoom':
          canvas?.zoom(action.action);
          return true;
        default:
          break;
      }
      if (!session) return false;
      const busy = session.gestureActive || canvas?.interaction.busy === true;
      const selected = session.selection.length > 0;

      switch (action.type) {
        case 'edit':
          if (action.action === 'deselect') {
            if (busy) canvas?.interaction.cancel();
            else session.clearSelection();
            return true;
          }
          if (busy) return true;
          if (action.action === 'undo') session.undo();
          else if (action.action === 'redo') session.redo();
          else if (action.action === 'select-all') {
            if (canvas) canvas.interaction.selectAll();
            else session.selectAll();
          } else if (selected) {
            session.execute(action.action === 'delete' ? deleteNodes : duplicateNodes, undefined);
          }
          return true;
        case 'arrow': {
          if (busy) return true;
          if (selected) {
            const step = action.large ? 10 : 1;
            canvas?.interaction.nudge(action.dx * step, action.dy * step);
            return true;
          }
          if (!onCanvas || !canvas) return false;
          const step = action.large ? ARROW_STEP_LARGE : ARROW_STEP;
          canvas.panBy(-action.dx * step, -action.dy * step);
          return true;
        }
        case 'sibling':
          // Sin selección, Tab sigue moviendo el foco: el lienzo no atrapa el teclado.
          if (!onCanvas || !selected || busy || !canvas) return false;
          canvas.interaction.selectSibling(action.direction);
          return true;
        case 'enter':
          if (!onCanvas || busy || !canvas) return false;
          if (CREATION_TOOLS[useToolStore.getState().active]) {
            canvas.interaction.createAt(canvas.viewCenter);
          } else {
            canvas.interaction.selectChildren();
          }
          return true;
        case 'parent':
          if (!onCanvas || busy || !canvas) return false;
          canvas.interaction.selectParent();
          return true;
        default:
          return false;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, controller, openHelp, setTool]);
}
