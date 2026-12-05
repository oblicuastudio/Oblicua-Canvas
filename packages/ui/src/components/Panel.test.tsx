import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Panel } from './Panel';

afterEach(cleanup);

describe('Panel', () => {
  it('es un landmark complementario nombrado por su título', () => {
    render(
      <Panel title="Capas">
        <p>contenido</p>
      </Panel>,
    );

    const panel = screen.getByRole('complementary', { name: 'Capas' });
    expect(panel.textContent).toContain('contenido');
    expect(screen.getByRole('heading', { level: 2, name: 'Capas' })).toBeTruthy();
  });
});
