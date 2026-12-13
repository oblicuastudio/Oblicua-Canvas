import { describe, expect, it } from 'vitest';
import {
  editActionForKey,
  SHORTCUT_GROUPS,
  shortcutAction,
  shouldIgnoreShortcut,
  toolForKey,
} from './shortcuts';

const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});

describe('toolForKey', () => {
  it('asigna cada atajo a su herramienta, sin importar mayúsculas', () => {
    expect(toolForKey(key('v'))).toBe('move');
    expect(toolForKey(key('R'))).toBe('rectangle');
    expect(toolForKey(key('o'))).toBe('ellipse');
    expect(toolForKey(key('t'))).toBe('text');
  });

  it('ignora teclas sin atajo y combinaciones con modificadores', () => {
    expect(toolForKey(key('x'))).toBe('connector');
    expect(toolForKey(key('q'))).toBeUndefined();
    expect(toolForKey(key('Enter'))).toBeUndefined();
    expect(toolForKey(key('r', { ctrlKey: true }))).toBeUndefined();
    expect(toolForKey(key('v', { metaKey: true }))).toBeUndefined();
    expect(toolForKey(key('t', { altKey: true }))).toBeUndefined();
  });
});

describe('editActionForKey', () => {
  const press = (
    k: string,
    mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {},
  ) => ({
    ...key(k),
    shiftKey: false,
    ...mods,
  });

  it('deshace y rehace con Ctrl o ⌘', () => {
    expect(editActionForKey(press('z', { ctrlKey: true }))).toBe('undo');
    expect(editActionForKey(press('z', { metaKey: true }))).toBe('undo');
    expect(editActionForKey(press('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    // Ctrl/⌘+Y es el modo contornos, como en Figma (H35).
    expect(editActionForKey(press('y', { ctrlKey: true }))).toBeUndefined();
  });

  it('elimina con Supr o Retroceso y quita la selección con Esc', () => {
    expect(editActionForKey(press('Delete'))).toBe('delete');
    expect(editActionForKey(press('Backspace'))).toBe('delete');
    expect(editActionForKey(press('Escape'))).toBe('deselect');
  });

  it('ignora el resto', () => {
    expect(editActionForKey(press('z'))).toBeUndefined();
    expect(editActionForKey(press('z', { ctrlKey: true, altKey: true }))).toBeUndefined();
    expect(editActionForKey(press('Delete', { ctrlKey: true }))).toBeUndefined();
  });
});

describe('shouldIgnoreShortcut', () => {
  it('ignora teclas escritas en campos de texto', () => {
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    expect(shouldIgnoreShortcut(input)).toBe(true);
    expect(shouldIgnoreShortcut(editable)).toBe(true);
  });

  it('ignora teclas dentro de listas con búsqueda por tipeo', () => {
    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    const option = document.createElement('div');
    listbox.append(option);
    expect(shouldIgnoreShortcut(option)).toBe(true);
  });

  it('acepta teclas sobre el resto de la interfaz', () => {
    expect(shouldIgnoreShortcut(document.body)).toBe(false);
    expect(shouldIgnoreShortcut(document.createElement('button'))).toBe(false);
    expect(shouldIgnoreShortcut(null)).toBe(false);
  });
});

describe('shortcutAction', () => {
  const press = (overrides: Partial<Parameters<typeof shortcutAction>[0]>) => ({
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  });

  it('Ctrl/⌘+Alt+P ejecuta el último plugin; Ctrl/⌘+P abre las acciones rápidas', () => {
    const run = { type: 'plugin', action: 'run-last' };
    expect(shortcutAction(press({ key: 'p', code: 'KeyP', ctrlKey: true, altKey: true }))).toEqual(
      run,
    );
    expect(shortcutAction(press({ key: 'p', code: 'KeyP', metaKey: true, altKey: true }))).toEqual(
      run,
    );
    expect(
      shortcutAction(
        press({ key: 'p', code: 'KeyP', ctrlKey: true, altKey: true, shiftKey: true }),
      ),
    ).toBeUndefined();
    expect(shortcutAction(press({ key: 'p', code: 'KeyP', ctrlKey: true }))).toEqual({
      type: 'palette',
    });
    expect(
      shortcutAction(press({ key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true })),
    ).toBeUndefined();
  });

  it('reúne herramientas, edición, zoom, flechas y navegación de capas', () => {
    expect(shortcutAction(press({ key: 'r' }))).toEqual({ type: 'tool', tool: 'rectangle' });
    expect(shortcutAction(press({ key: 'R', shiftKey: true }))).toBeUndefined();
    expect(shortcutAction(press({ key: 'd', ctrlKey: true }))).toEqual({
      type: 'edit',
      action: 'duplicate',
    });
    expect(shortcutAction(press({ key: 'a', metaKey: true }))).toEqual({
      type: 'edit',
      action: 'select-all',
    });
    expect(shortcutAction(press({ key: '=', ctrlKey: true }))).toEqual({
      type: 'zoom',
      action: 'in',
    });
    expect(shortcutAction(press({ key: 'ArrowLeft', shiftKey: true }))).toEqual({
      type: 'arrow',
      dx: -1,
      dy: 0,
      large: true,
    });
    expect(shortcutAction(press({ key: 'ArrowDown' }))).toEqual({
      type: 'arrow',
      dx: 0,
      dy: 1,
      large: false,
    });
    expect(shortcutAction(press({ key: 'ArrowUp', ctrlKey: true }))).toBeUndefined();
    expect(shortcutAction(press({ key: 'Tab', shiftKey: true }))).toEqual({
      type: 'sibling',
      direction: -1,
    });
    expect(shortcutAction(press({ key: 'Enter' }))).toEqual({ type: 'enter' });
    expect(shortcutAction(press({ key: 'Enter', shiftKey: true }))).toEqual({ type: 'parent' });
    // Como en Figma: Ctrl/⌘+/ abre las acciones rápidas y Ctrl/⌘+Mayús+? los atajos.
    expect(shortcutAction(press({ key: '/', code: 'Slash', ctrlKey: true }))).toEqual({
      type: 'palette',
    });
    expect(
      shortcutAction(press({ key: '?', code: 'Slash', ctrlKey: true, shiftKey: true })),
    ).toEqual({ type: 'help' });
    expect(shortcutAction(press({ key: 'c', ctrlKey: true }))).toBeUndefined();
    expect(shortcutAction(press({ key: 'x' }))).toEqual({ type: 'tool', tool: 'connector' });
    expect(shortcutAction(press({ key: 'q' }))).toBeUndefined();
  });

  it("Ctrl/⌘+Y alterna los contornos y Mayús+' la grilla de píxeles (H35)", () => {
    expect(shortcutAction(press({ key: 'y', code: 'KeyY', ctrlKey: true }))).toEqual({
      type: 'view',
      option: 'outlines',
    });
    expect(shortcutAction(press({ key: 'y', code: 'KeyY', metaKey: true }))).toEqual({
      type: 'view',
      option: 'outlines',
    });
    expect(shortcutAction(press({ key: '"', code: 'Quote', shiftKey: true }))).toEqual({
      type: 'view',
      option: 'pixel-grid',
    });
    expect(
      shortcutAction(press({ key: 'Y', code: 'KeyY', ctrlKey: true, shiftKey: true })),
    ).toBeUndefined();
  });

  it('la tecla de menú y Mayús+F10 abren el menú contextual (H34)', () => {
    expect(shortcutAction(press({ key: 'ContextMenu' }))).toEqual({ type: 'context-menu' });
    expect(shortcutAction(press({ key: 'F10', shiftKey: true }))).toEqual({
      type: 'context-menu',
    });
    expect(shortcutAction(press({ key: 'F10' }))).toBeUndefined();
  });

  it('el diálogo lista cada herramienta con su tecla', () => {
    const tools = SHORTCUT_GROUPS[0]?.entries ?? [];
    expect(tools.map((entry) => entry.keys[0]?.join('+'))).toEqual([
      'V',
      'F',
      'shift+S',
      'S',
      'R',
      'L',
      'O',
      'R',
      'X',
      'M',
      'E',
      'P',
      'T',
      'H',
      'C',
    ]);
    for (const group of SHORTCUT_GROUPS) expect(group.entries.length).toBeGreaterThan(0);
  });
});
