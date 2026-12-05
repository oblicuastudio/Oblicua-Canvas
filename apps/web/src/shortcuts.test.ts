import { describe, expect, it } from 'vitest';
import { shouldIgnoreShortcut, toolForKey } from './shortcuts';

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
    expect(toolForKey(key('x'))).toBeUndefined();
    expect(toolForKey(key('Enter'))).toBeUndefined();
    expect(toolForKey(key('r', { ctrlKey: true }))).toBeUndefined();
    expect(toolForKey(key('v', { metaKey: true }))).toBeUndefined();
    expect(toolForKey(key('t', { altKey: true }))).toBeUndefined();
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
