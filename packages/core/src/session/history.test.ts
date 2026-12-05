import { describe, expect, it } from 'vitest';
import { History, type HistoryEntry } from './history';

const entry = (commandId: string, time = 0, mergeKey?: string): HistoryEntry => ({
  commandId,
  forward: [{ op: 'set', id: 'a', key: 'name', value: commandId }],
  inverse: [{ op: 'set', id: 'a', key: 'name', value: '' }],
  selectionBefore: [],
  selectionAfter: [],
  pageBefore: 'p',
  pageAfter: 'p',
  mergeKey,
  time,
});

describe('History', () => {
  it('respeta el límite descartando los pasos más viejos', () => {
    const history = new History(3);
    for (const id of ['a', 'b', 'c', 'd']) history.record(entry(id));
    expect(history.undoCount).toBe(3);
    expect(history.takeUndo()?.commandId).toBe('d');
    expect(history.takeUndo()?.commandId).toBe('c');
    expect(history.takeUndo()?.commandId).toBe('b');
    expect(history.takeUndo()).toBeUndefined();
  });

  it('muestra el próximo paso a deshacer y a rehacer', () => {
    const history = new History();
    history.record(entry('crear'));
    expect(history.peekUndo()?.commandId).toBe('crear');
    const taken = history.takeUndo();
    if (taken) history.pushRedo(taken);
    expect(history.peekRedo()?.commandId).toBe('crear');
    expect(history.canRedo).toBe(true);
    history.clear();
    expect(history.canUndo || history.canRedo).toBe(false);
  });

  it('fusiona solo con la misma clave y dentro de la ventana', () => {
    const history = new History(500, 1000);
    history.record(entry('op', 0, 'k'));
    history.record(entry('op', 500, 'k'));
    history.record(entry('op', 2000, 'k'));
    history.record(entry('op', 2100, 'otra'));
    history.record(entry('op', 2200));
    expect(history.undoCount).toBe(4);
    const merged =
      history.takeUndo() && history.takeUndo() && history.takeUndo() && history.takeUndo();
    expect(merged?.forward).toHaveLength(2);
    expect(merged?.inverse).toHaveLength(2);
  });
});
