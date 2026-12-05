import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolRail } from './ToolRail';

const items = [
  { id: 'move', label: 'Mover', shortcut: 'V', icon: <svg /> },
  { id: 'rect', label: 'Rectángulo', shortcut: 'R', icon: <svg /> },
] as const;

afterEach(cleanup);

describe('ToolRail', () => {
  it('expone una barra con un grupo de opción única y marca la herramienta activa', () => {
    render(
      <ToolRail
        label="Herramientas"
        groupLabel="Herramienta activa"
        items={items}
        selected="move"
        onSelect={() => {}}
      />,
    );

    expect(screen.getByRole('toolbar', { name: 'Herramientas' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Herramienta activa' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Mover' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Rectángulo' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('avisa qué herramienta se eligió', async () => {
    const onSelect = vi.fn();
    render(
      <ToolRail
        label="Herramientas"
        groupLabel="Herramienta activa"
        items={items}
        selected="move"
        onSelect={onSelect}
      />,
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Rectángulo' }));

    expect(onSelect).toHaveBeenCalledWith('rect');
  });

  it('no avisa nada al volver a elegir la herramienta activa', async () => {
    const onSelect = vi.fn();
    render(
      <ToolRail
        label="Herramientas"
        groupLabel="Herramienta activa"
        items={items}
        selected="move"
        onSelect={onSelect}
      />,
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Mover' }));

    expect(onSelect).not.toHaveBeenCalled();
  });
});
