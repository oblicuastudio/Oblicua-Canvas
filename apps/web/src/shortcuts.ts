import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import {
  type AlignEdge,
  alignNodes,
  booleanNodes,
  createComponent,
  deleteNodes,
  detachInstance,
  distributeNodes,
  duplicateNodes,
  findSimilar,
  groupNodes,
  inverseSelection,
  ModelError,
  removeSections,
  reorderNodes,
  type Session,
  type SimilarCriterion,
  ungroupNodes,
  updateNodes,
  useAsMask,
  wrapInSection,
} from '@oblicua-canvas/core';
import type { BooleanOperation } from '@oblicua-canvas/format';
import { i18n } from '@oblicua-canvas/i18n';
import { flattenNodes } from '@oblicua-canvas/vector';
import { useEffect } from 'react';
import type { CanvasController } from './canvas/controller';
import { loadedEngine } from './canvas/engine';
import {
  ARROW_STEP,
  ARROW_STEP_LARGE,
  type ZoomAction,
  zoomActionForKey,
} from './canvas/navigation';
import { useViewStore } from './canvas/view-store';
import { copySelection, cutSelection, pasteCopied } from './clipboard';
import { useContextMenu } from './context-menu/store';
import { toggleDevMode } from './devmode/devmode';
import { fileActions } from './files/actions';
import { useFindStore } from './find/store';
import { addAutoLayout, tidyNodes } from './interaction/commands';
import { CREATION_TOOLS, nextName } from './nodes';
import { usePanelStore } from './panels/panel-store';
import { pluginActions } from './plugins/actions';
import { copySelectionProperties, pasteSelectionProperties } from './properties-clipboard';
import { TOOLS, type ToolId, useToolStore } from './tools';
import { useVersionsUi } from './versions/actions';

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
  return TOOLS.find((tool) => !tool.shift && tool.shortcut === key)?.id;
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
  | { type: 'help' }
  | { type: 'palette' }
  | { type: 'find' }
  | { type: 'select'; action: 'inverse' | SimilarCriterion }
  | { type: 'properties'; action: 'copy' | 'paste' }
  | { type: 'clipboard'; action: 'copy' | 'cut' | 'paste' }
  | { type: 'context-menu' }
  | { type: 'arrange'; action: ArrangeAction }
  | { type: 'align'; edge: AlignEdge }
  | { type: 'distribute'; axis: 'x' | 'y' }
  | { type: 'tidy' }
  | { type: 'rulers' }
  | { type: 'view'; option: ViewOption }
  | { type: 'devmode' }
  | { type: 'layout'; action: 'add' | 'remove' }
  | { type: 'file'; action: 'open' | 'save' | 'save-as' | 'export' | 'place-image' }
  | { type: 'plugin'; action: 'run-last' }
  | { type: 'versions'; action: 'save' | 'show' };

/** Opciones de cómo se ve el lienzo (H35, ADR 0051). */
export type ViewOption = 'outlines' | 'pixel-preview' | 'pixel-grid' | 'layout-guides';

export function toggleViewOption(option: ViewOption): void {
  const view = useViewStore.getState();
  if (option === 'outlines') view.toggleOutlines();
  else if (option === 'pixel-preview') view.togglePixelPreview();
  else if (option === 'pixel-grid') view.togglePixelGrid();
  else view.toggleLayoutGuides();
}

export type ArrangeAction =
  | 'group'
  | 'ungroup'
  | 'forward'
  | 'backward'
  | 'front'
  | 'back'
  | 'toggle-visible'
  | 'toggle-locked'
  | 'rename'
  | 'flatten'
  | 'mask'
  | 'component'
  | 'detach'
  | 'section'
  | 'unsection'
  | BooleanOperation;

/** Alt + Mayús + letra: operaciones booleanas, como en Figma. */
const BOOLEAN_KEYS: Record<string, BooleanOperation> = {
  KeyU: 'union',
  KeyS: 'subtract',
  KeyI: 'intersect',
  KeyE: 'exclude',
};

/** Nombre de la capa que crea cada operación booleana (como Figma: "Union", "Subtract"…). */
export const BOOLEAN_LABELS: Record<BooleanOperation, MessageDescriptor> = {
  union: msg`Unión`,
  subtract: msg`Resta`,
  intersect: msg`Intersección`,
  exclude: msg`Exclusión`,
};

/** Alt + letra (por tecla física: en Mac, Alt cambia el carácter). Como en Figma. */
const ALIGN_KEYS: Record<string, AlignEdge> = {
  KeyA: 'left',
  KeyH: 'center',
  KeyD: 'right',
  KeyW: 'top',
  KeyV: 'middle',
  KeyS: 'bottom',
};

const ARROWS: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Qué hace una combinación de teclas, o `undefined` si no es un atajo. */
export function shortcutAction(event: FullKeyInfo): ShortcutAction | undefined {
  const command = event.ctrlKey || event.metaKey;
  // Como en Figma: Ctrl/⌘+/ o Ctrl/⌘+P abren las acciones rápidas, y Ctrl/⌘+Mayús+? los atajos.
  if (
    command &&
    !event.altKey &&
    (event.code === 'Slash' || event.key === '/' || event.key === '?')
  ) {
    return event.shiftKey ? { type: 'help' } : { type: 'palette' };
  }
  if (command && !event.altKey && !event.shiftKey && event.code === 'KeyP') {
    return { type: 'palette' };
  }
  // Buscar y reemplazar (H36), como en Figma.
  if (command && !event.altKey && !event.shiftKey && event.code === 'KeyF') {
    return { type: 'find' };
  }
  if (event.key === 'F2' && !command && !event.altKey) return { type: 'arrange', action: 'rename' };
  // Tecla de menú o Mayús+F10: el menú contextual de la selección, sin mouse.
  if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey && !command)) {
    return { type: 'context-menu' };
  }
  if (command && !event.altKey) {
    if (event.code === 'KeyO' && !event.shiftKey) return { type: 'file', action: 'open' };
    if (event.code === 'KeyS') return { type: 'file', action: event.shiftKey ? 'save-as' : 'save' };
    if (event.code === 'KeyE' && event.shiftKey) return { type: 'file', action: 'export' };
    if (event.code === 'KeyK' && event.shiftKey) return { type: 'file', action: 'place-image' };
  }
  if (command && event.altKey && !event.shiftKey) {
    // Guardar en el historial de versiones, como en Figma.
    if (event.code === 'KeyS') return { type: 'versions', action: 'save' };
    if (event.code === 'KeyC') return { type: 'properties', action: 'copy' };
    if (event.code === 'KeyV') return { type: 'properties', action: 'paste' };
    if (event.code === 'KeyM') return { type: 'arrange', action: 'mask' };
    if (event.code === 'KeyK') return { type: 'arrange', action: 'component' };
    if (event.code === 'KeyB') return { type: 'arrange', action: 'detach' };
    if (event.code === 'KeyP') return { type: 'plugin', action: 'run-last' };
  }
  if (command && !event.altKey) {
    const key = event.key.toLowerCase();
    if (event.code === 'KeyG')
      return { type: 'arrange', action: event.shiftKey ? 'ungroup' : 'group' };
    if (event.code === 'KeyE' && !event.shiftKey) return { type: 'arrange', action: 'flatten' };
    if (event.shiftKey && event.code === 'KeyA') return { type: 'select', action: 'inverse' };
    if (event.shiftKey && event.code === 'KeyH')
      return { type: 'arrange', action: 'toggle-visible' };
    if (event.shiftKey && event.code === 'KeyL')
      return { type: 'arrange', action: 'toggle-locked' };
    if (event.code === 'BracketRight' || key === ']') {
      return { type: 'arrange', action: event.shiftKey ? 'front' : 'forward' };
    }
    if (event.code === 'BracketLeft' || key === '[') {
      return { type: 'arrange', action: event.shiftKey ? 'back' : 'backward' };
    }
  }
  if (event.altKey && !command) {
    if (event.shiftKey && event.code === 'KeyA') return { type: 'layout', action: 'remove' };
    if (event.shiftKey && event.code === 'KeyH') return { type: 'distribute', axis: 'x' };
    if (event.shiftKey && event.code === 'KeyV') return { type: 'distribute', axis: 'y' };
    const operation = event.shiftKey ? BOOLEAN_KEYS[event.code] : undefined;
    if (operation) return { type: 'arrange', action: operation };
    const edge = event.shiftKey ? undefined : ALIGN_KEYS[event.code];
    if (edge) return { type: 'align', edge };
  }
  if (!command && !event.altKey && event.shiftKey && event.code === 'KeyR')
    return { type: 'rulers' };
  // Como en Figma: Ctrl/⌘+Y es el modo contornos (rehacer queda en Ctrl/⌘+Mayús+Z).
  if (command && !event.altKey && !event.shiftKey && event.code === 'KeyY') {
    return { type: 'view', option: 'outlines' };
  }
  if (!command && !event.altKey && event.shiftKey && event.code === 'Quote') {
    return { type: 'view', option: 'pixel-grid' };
  }
  if (!command && !event.altKey && event.shiftKey && event.code === 'KeyG') {
    return { type: 'view', option: 'layout-guides' };
  }
  if (!command && !event.altKey && event.shiftKey && event.code === 'KeyD')
    return { type: 'devmode' };
  if (!command && !event.altKey && event.shiftKey && event.code === 'KeyA') {
    return { type: 'layout', action: 'add' };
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
  // Sección (Mayús+S), como en Figma.
  if (event.shiftKey && event.code === 'KeyS') return { type: 'tool', tool: 'section' };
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
    entries: TOOLS.filter((tool) => tool.shortcut !== '').map((tool) => ({
      label: tool.label,
      keys: [tool.shift ? ['shift', tool.shortcut] : [tool.shortcut]],
    })),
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
      { label: msg`Menú contextual de la selección`, keys: [['shift', 'F10']] },
      { label: msg`Invertir la selección`, keys: [['mod', 'shift', 'A']] },
    ],
  },
  {
    title: msg`Edición`,
    entries: [
      { label: msg`Deshacer`, keys: [['mod', 'Z']] },
      { label: msg`Buscar y reemplazar`, keys: [['mod', 'F']] },
      {
        label: msg`Rehacer`,
        keys: [['mod', 'shift', 'Z']],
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
      { label: msg`Copiar propiedades`, keys: [['mod', 'alt', 'C']] },
      { label: msg`Pegar propiedades`, keys: [['mod', 'alt', 'V']] },
      { label: msg`Empujar 1 px (10 px con Mayús)`, keys: [['arrows'], ['shift', 'arrows']] },
      { label: msg`Mover en un solo eje`, keys: [['shift', 'drag']] },
      { label: msg`Redimensionar en proporción`, keys: [['shift', 'drag']] },
      { label: msg`Redimensionar o crear desde el centro`, keys: [['alt', 'drag']] },
      { label: msg`Crear la forma en el centro de la vista`, keys: [['enter']] },
    ],
  },
  {
    title: msg`Capas`,
    entries: [
      {
        label: msg`Agrupar y desagrupar`,
        keys: [
          ['mod', 'G'],
          ['mod', 'shift', 'G'],
        ],
      },
      {
        label: msg`Traer adelante y mandar atrás`,
        keys: [
          ['mod', ']'],
          ['mod', '['],
        ],
      },
      {
        label: msg`Traer al frente y mandar al fondo`,
        keys: [
          ['mod', 'shift', ']'],
          ['mod', 'shift', '['],
        ],
      },
      { label: msg`Ocultar o mostrar`, keys: [['mod', 'shift', 'H']] },
      { label: msg`Bloquear o desbloquear`, keys: [['mod', 'shift', 'L']] },
      { label: msg`Renombrar`, keys: [['F2']] },
      { label: msg`Aplanar (convertir a vector)`, keys: [['mod', 'E']] },
      { label: msg`Usar como máscara`, keys: [['mod', 'alt', 'M']] },
      { label: msg`Crear componente`, keys: [['mod', 'alt', 'K']] },
      { label: msg`Desacoplar instancia`, keys: [['mod', 'alt', 'B']] },
      { label: msg`Agregar auto-layout`, keys: [['shift', 'A']] },
      { label: msg`Quitar el auto-layout`, keys: [['alt', 'shift', 'A']] },
      { label: msg`Unión`, keys: [['alt', 'shift', 'U']] },
      { label: msg`Resta`, keys: [['alt', 'shift', 'S']] },
      { label: msg`Intersección`, keys: [['alt', 'shift', 'I']] },
      { label: msg`Exclusión`, keys: [['alt', 'shift', 'E']] },
    ],
  },
  {
    title: msg`Plugins`,
    entries: [{ label: msg`Ejecutar el último plugin`, keys: [['mod', 'alt', 'P']] }],
  },
  {
    title: msg`Archivo`,
    entries: [
      { label: msg`Abrir un archivo`, keys: [['mod', 'O']] },
      { label: msg`Guardar`, keys: [['mod', 'S']] },
      { label: msg`Guardar como`, keys: [['mod', 'shift', 'S']] },
      { label: msg`Guardar en el historial de versiones`, keys: [['mod', 'alt', 'S']] },
      { label: msg`Exportar la selección`, keys: [['mod', 'shift', 'E']] },
      { label: msg`Colocar una imagen`, keys: [['mod', 'shift', 'K']] },
    ],
  },
  {
    title: msg`Vectores`,
    entries: [
      { label: msg`Editar los puntos`, keys: [['enter'], ['click', 'click']] },
      { label: msg`Pluma: punto curvo`, keys: [['drag']] },
      { label: msg`Pluma: segmento a 45°`, keys: [['shift', 'click']] },
      { label: msg`Terminar la forma o salir`, keys: [['enter'], ['esc']] },
      { label: msg`Alternar punto recto y curvo`, keys: [['click', 'click']] },
      { label: msg`Mover una manija sola`, keys: [['alt', 'drag']] },
    ],
  },
  {
    title: msg`Alinear`,
    entries: [
      {
        label: msg`A la izquierda, al centro y a la derecha`,
        keys: [
          ['alt', 'A'],
          ['alt', 'H'],
          ['alt', 'D'],
        ],
      },
      {
        label: msg`Arriba, al medio y abajo`,
        keys: [
          ['alt', 'W'],
          ['alt', 'V'],
          ['alt', 'S'],
        ],
      },
      {
        label: msg`Distribuir en horizontal y en vertical`,
        keys: [
          ['alt', 'shift', 'H'],
          ['alt', 'shift', 'V'],
        ],
      },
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
      { label: msg`Mostrar u ocultar las reglas`, keys: [['shift', 'R']] },
      { label: msg`Guías de los marcos`, keys: [['shift', 'G']] },
      { label: msg`Modo contornos`, keys: [['mod', 'Y']] },
      { label: msg`Grilla de píxeles (desde 800 %)`, keys: [['shift', "'"]] },
      { label: msg`Modo desarrollador`, keys: [['shift', 'D']] },
      { label: msg`Medir la distancia a otra capa`, keys: [['alt']] },
      {
        label: msg`Acciones rápidas`,
        keys: [
          ['mod', '/'],
          ['mod', 'P'],
        ],
      },
      { label: msg`Atajos de teclado`, keys: [['mod', 'shift', '?']] },
    ],
  },
];

// ── Despacho ──────────────────────────────────────────────────────────────────

export interface ShortcutHandlers {
  session: Session | undefined;
  controller: () => CanvasController | undefined;
  openHelp: () => void;
  openPalette: () => void;
}

/** Dónde ocurre la acción: el teclado lo deduce del evento; las acciones rápidas, no. */
export interface ActionContext {
  session: Session | undefined;
  canvas: CanvasController | undefined;
  /** La acción viene del lienzo enfocado (flechas, Tab y Enter solo actúan ahí). */
  onCanvas: boolean;
  /** Tecla mantenida apretada (no repite herramientas ni plugins). */
  repeat: boolean;
  /** El foco está en la lista de páginas (F2 renombra la página). */
  inPages: boolean;
  /** Punto de la página donde se pidió (clic derecho): "Pegar aquí" pega ahí. */
  point?: { x: number; y: number } | undefined;
  openHelp: () => void;
  openPalette: () => void;
}

/** Ejecuta una acción; devuelve `false` si en este contexto no hace nada. */
export function performAction(action: ShortcutAction, context: ActionContext): boolean {
  const { session, canvas, onCanvas } = context;
  switch (action.type) {
    case 'help':
      context.openHelp();
      return true;
    case 'palette':
      context.openPalette();
      return true;
    case 'find':
      useFindStore.getState().show();
      return true;
    case 'tool':
      if (!context.repeat) useToolStore.getState().setActive(action.tool);
      return true;
    case 'zoom':
      canvas?.zoom(action.action);
      return true;
    case 'rulers':
      useViewStore.getState().toggleRulers();
      return true;
    case 'view':
      toggleViewOption(action.option);
      return true;
    case 'devmode':
      toggleDevMode();
      return true;
    case 'file':
      if (action.action === 'open') void fileActions.open();
      else if (action.action === 'export') {
        if (session) void fileActions.exportNodes(session.selection);
      } else if (action.action === 'place-image') void fileActions.placeImage();
      else void fileActions.save(action.action === 'save-as');
      return true;
    case 'plugin':
      if (!context.repeat) void pluginActions.runLast();
      return true;
    case 'versions':
      if (action.action === 'save' && session?.readOnly !== false) return true;
      useVersionsUi.getState().setOpen(action.action === 'save' ? 'save' : 'history');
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
      if (
        useToolStore.getState().active === 'move' &&
        (canvas.interaction.editSelectedText() || canvas.interaction.editSelectedVector())
      ) {
        return true;
      }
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
    case 'arrange':
      if (busy) return true;
      arrange(session, action.action, context.inPages);
      return true;
    case 'align':
      if (busy || !selected) return selected;
      session.execute(alignNodes, { edge: action.edge });
      return true;
    case 'distribute':
      if (busy || !selected) return selected;
      session.execute(distributeNodes, { axis: action.axis });
      return true;
    case 'tidy':
      if (busy || !selected) return selected;
      session.execute(tidyNodes, { ids: session.selection });
      return true;
    case 'layout':
      if (busy || !selected) return selected;
      autoLayout(session, action.action);
      return true;
    case 'select': {
      if (busy) return true;
      const ids =
        action.action === 'inverse'
          ? inverseSelection(session.doc, session.currentPage, session.selection)
          : findSimilar(session.doc, session.currentPage, session.selection, action.action);
      if (action.action === 'inverse' || ids.length > 0) session.select(ids);
      return true;
    }
    case 'context-menu': {
      if (busy || !canvas) return true;
      const bounds = session.selectionBounds();
      const center = bounds
        ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
        : canvas.viewCenter;
      const client = canvas.toClient(center);
      useContextMenu
        .getState()
        .show({ clientX: client.x, clientY: client.y, point: center, hits: [] });
      return true;
    }
    case 'clipboard':
      if (busy) return true;
      if (action.action === 'copy') copySelection(session);
      else if (action.action === 'cut') cutSelection(session);
      else pasteCopied(session, canvas?.view, context.point);
      return true;
    case 'properties':
      if (busy || !selected) return selected;
      if (action.action === 'copy') copySelectionProperties(session);
      else pasteSelectionProperties(session);
      return true;
    default:
      return false;
  }
}

/** Atiende todos los atajos de teclado del editor. */
export function useShortcuts({
  session,
  controller,
  openHelp,
  openPalette,
}: ShortcutHandlers): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      const action = shortcutAction(event);
      if (!action) {
        // Teclas propias de la pluma y de la edición de puntos (como B, el balde).
        if (!shouldIgnoreShortcut(event.target) && controller()?.handleToolKey(event)) {
          event.preventDefault();
        }
        return;
      }
      const context: ActionContext = {
        session,
        canvas: controller(),
        onCanvas:
          event.target instanceof Element && event.target.classList.contains('editor__canvas'),
        repeat: event.repeat,
        inPages: event.target instanceof Element && event.target.closest('.pages') !== null,
        openHelp,
        openPalette,
      };
      // Abrir, guardar, exportar y el último plugin funcionan desde cualquier lugar, como en
      // Figma (también escribiendo).
      if (action.type === 'file' || action.type === 'plugin' || action.type === 'find') {
        event.preventDefault();
        performAction(action, context);
        return;
      }
      // En listas (páginas) los atajos se ignoran por la búsqueda por tipeo, salvo F2.
      const rename = action.type === 'arrange' && action.action === 'rename';
      const typing =
        event.target instanceof Element && event.target.closest(TEXT_INPUT_SELECTOR) !== null;
      if (rename ? typing : shouldIgnoreShortcut(event.target)) return;
      if (controller()?.handleToolKey(event)) {
        event.preventDefault();
        return;
      }
      if (performAction(action, context)) event.preventDefault();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, controller, openHelp, openPalette]);
}

/** Agregar o quitar el auto-layout de la selección (Mayús+A y Alt+Mayús+A). */
function autoLayout(session: Session, action: 'add' | 'remove'): void {
  try {
    if (action === 'add') {
      session.execute(addAutoLayout, {
        name: nextName(session, 'frame', i18n._(msg`Marco`)),
      });
      return;
    }
    const ids = session.selection.filter((id) => {
      const node = session.doc.get(id) as { layout?: unknown } | undefined;
      return node?.layout !== undefined;
    });
    if (ids.length > 0) session.execute(updateNodes, { ids, props: { layout: undefined } });
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
  }
}

/** Acciones sobre las capas seleccionadas (o, para renombrar, también la página). */
function arrange(session: Session, action: ArrangeAction, inPages: boolean): void {
  const selection = session.selection;
  if (action === 'rename') {
    // En la lista de páginas, F2 renombra la página; en el resto, la primera capa elegida.
    const target = inPages ? session.currentPage : selection[0];
    if (target !== undefined) usePanelStore.getState().setRenaming(target);
    return;
  }
  if (selection.length === 0) return;
  try {
    switch (action) {
      case 'group':
        session.execute(groupNodes, undefined);
        break;
      case 'ungroup':
        session.execute(ungroupNodes, undefined);
        break;
      case 'section':
        session.execute(wrapInSection, {
          name: nextName(session, 'section', i18n._(msg`Sección`)),
        });
        break;
      case 'unsection':
        session.execute(removeSections, undefined);
        break;
      case 'flatten':
        session.execute(flattenNodes, loadedEngine ? { pathOps: loadedEngine.pathOps } : undefined);
        break;
      case 'component':
        session.execute(createComponent, { name: i18n._(msg`Componente`) });
        break;
      case 'detach':
        session.execute(detachInstance, undefined);
        break;
      case 'mask':
        session.execute(useAsMask, { groupName: i18n._(msg`Grupo de máscara`) });
        break;
      case 'union':
      case 'subtract':
      case 'intersect':
      case 'exclude':
        session.execute(booleanNodes, {
          operation: action,
          name: i18n._(BOOLEAN_LABELS[action]),
        });
        break;
      case 'forward':
      case 'backward':
      case 'front':
      case 'back':
        session.execute(reorderNodes, { direction: action });
        break;
      case 'toggle-visible':
      case 'toggle-locked': {
        const key = action === 'toggle-visible' ? 'visible' : 'locked';
        // Si alguno no lo tiene, se aplica a todos; si todos lo tienen, se quita.
        const all = selection.every((id) => {
          const node = session.doc.get(id) as Record<string, unknown> | undefined;
          return node?.[key] === (key !== 'visible');
        });
        const value = key === 'visible' ? all : !all;
        session.execute(updateNodes, { props: { [key]: value } });
        break;
      }
    }
  } catch (error) {
    // Agrupar capas de distintos contenedores, por ejemplo: no se hace nada.
    if (!(error instanceof ModelError)) throw error;
  }
}
