import { expect, test } from '@playwright/test';
import { collectErrors, createWith, layer, openEditor } from './helpers';

/** La Pizarra es un espacio aparte del mismo archivo (ADR 0074), no convierte la página. */
test.describe('espacio de la Pizarra', () => {
  test('elegir Pizarra abre una pizarra en blanco y Diseño vuelve a la página de diseño', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 'r', 200, 200);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    const pages = page.getByRole('listbox', { name: 'Páginas' });

    await page.getByRole('radio', { name: 'Pizarra' }).click();
    // Una pizarra nueva, vacía, y la lista muestra solo las pizarras.
    await expect(pages.getByRole('option')).toHaveCount(1);
    await expect(pages.getByRole('option', { name: 'Pizarra 1' })).toBeVisible();
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(0);
    // El "+" crea otra pizarra.
    await page.getByRole('button', { name: 'Agregar página' }).click();
    await expect(pages.getByRole('option', { name: 'Pizarra 2' })).toBeVisible();

    await page.getByRole('radio', { name: 'Diseño' }).click();
    await expect(pages.getByRole('option')).toHaveCount(1);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    // Volver a la Pizarra lleva a la última pizarra visitada, sin crear otra.
    await page.getByRole('radio', { name: 'Pizarra' }).click();
    await expect(pages.getByRole('option')).toHaveCount(2);
    await expect(pages.getByRole('option', { name: 'Pizarra 2' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    errors.check();
  });
});
