import { expect, test } from '@playwright/test';
import { collectErrors } from './helpers';

/** Plantillas de pizarra de la comunidad (W6, ADR 0067). */
test.describe('plantillas de pizarra', () => {
  test('filtrar por Pizarra y abrir una: abre en el modo Pizarra', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Secciones' })
      .getByRole('button', { name: 'Comunidad' })
      .click();
    const filter = page.getByRole('radiogroup', { name: 'Tipo de plantilla' });
    await filter.getByRole('radio', { name: 'Pizarra' }).click();
    const list = page.getByRole('list', { name: 'Plantillas de la comunidad' });
    await expect(list.getByRole('listitem')).toHaveCount(6);
    await expect(list.getByRole('button', { name: 'Usar la plantilla App móvil' })).toHaveCount(0);

    await list.getByRole('button', { name: 'Usar la plantilla Retrospectiva' }).click();
    await expect(page.getByRole('radio', { name: 'Pizarra' })).toBeChecked();
    await expect(page.getByRole('row', { name: 'Qué salió bien' })).toBeVisible();
    errors.check();
  });
});
