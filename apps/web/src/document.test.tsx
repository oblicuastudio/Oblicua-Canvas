import { createNode, type NodeId, Session, updateNodes } from '@oblicua-canvas/core';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePanelVersion } from './document';

interface PanelProps {
  session: Session;
  id: NodeId;
  counter: { paints: number };
}
function Panel({ session, id, counter }: PanelProps) {
  usePanelVersion(session);
  counter.paints++;
  return createElement('p', null, session.doc.get(id)?.name);
}

/** Un panel que muestra el nombre de una capa y cuenta cuántas veces se pintó. */
function setup() {
  const session = Session.create();
  const id = session.execute(createNode, {
    type: 'rectangle',
    props: { size: { width: 10, height: 10 } },
  }) as NodeId;
  const counter = { paints: 0 };
  const main = document.createElement('main');
  main.tabIndex = 0;
  const side = document.createElement('div');
  const field = document.createElement('input');
  document.body.replaceChildren(main, side, field);
  const root = createRoot(side);
  act(() => root.render(createElement(Panel, { session, id, counter })));
  const name = (value: string) =>
    act(() => {
      session.execute(updateNodes, { ids: [id], props: { name: value } });
    });
  return { main, side, field, name, paints: () => counter.paints, root };
}

describe('los paneles en una ráfaga de cambios', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('desde el lienzo, el primero se ve enseguida y los demás se juntan', () => {
    const { main, side, name, paints } = setup();
    main.focus();
    const start = paints();
    name('a');
    expect(side.textContent).toBe('a');
    for (const value of ['ab', 'abc', 'abcd']) name(value);
    expect(paints() - start).toBe(1);
    act(() => void vi.advanceTimersByTime(300));
    expect(side.textContent).toBe('abcd');
    expect(paints() - start).toBe(2);
  });

  it('un clic muestra antes lo pendiente', () => {
    const { main, side, name } = setup();
    main.focus();
    name('a');
    name('ab');
    expect(side.textContent).toBe('a');
    act(() => void window.dispatchEvent(new Event('pointerdown')));
    expect(side.textContent).toBe('ab');
  });

  it('con el foco en un campo no se junta nada', () => {
    const { field, side, name } = setup();
    field.focus();
    for (const value of ['a', 'ab', 'abc']) {
      name(value);
      expect(side.textContent).toBe(value);
    }
  });
});
