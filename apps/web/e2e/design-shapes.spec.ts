import { expect, test } from '@playwright/test';
import { canvas, collectErrors, layer, openEditor } from './helpers';

/** Las formas de Diseño en un solo botón, con línea, polígono, estrella e imagen a la vista. */
test.describe('formas de Diseño', () => {
  test('el botón de formas muestra las formas; con L, la línea, sin tapar el lienzo', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    const bar = page.getByRole('radiogroup', { name: 'Herramienta activa' });
    await bar.getByRole('radio', { name: 'Rectángulo' }).click();
    const shapes = page.getByTestId('formas');
    await expect(shapes.getByRole('radio')).toHaveCount(5);
    await expect(shapes.getByRole('button', { name: 'Colocar una imagen…' })).toBeVisible();
    await shapes.getByRole('radio', { name: 'Estrella' }).click();
    await canvas(page).click({ position: { x: 300, y: 300 } });
    await expect(layer(page, 'Estrella 1')).toBeVisible();
    // El botón de la barra pasa a ser el de la estrella.
    await expect(bar.getByRole('radio', { name: 'Estrella' })).toBeVisible();

    // Con el atajo, la línea se elige sin mostrar la tira de formas.
    await canvas(page).click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('l');
    await expect(shapes).toHaveCount(0);
    await canvas(page).click({ position: { x: 300, y: 450 } });
    await expect(layer(page, 'Línea 1')).toBeVisible();
    errors.check();
  });
});
