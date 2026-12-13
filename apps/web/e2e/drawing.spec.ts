import { expect, test } from '@playwright/test';
import { canvas, collectErrors, dragOnCanvas, openEditor } from './helpers';

/** Lapicera, resaltador, borrador y sellos de la Pizarra (W5, ADR 0066). */
test.describe('lapicera y sellos', () => {
  test('dibujar, resaltar, borrar de una pasada y poner un sello', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await page.getByRole('radio', { name: 'Pizarra' }).click();
    await canvas(page).click({ position: { x: 5, y: 300 } });

    // M: la lapicera, con sus opciones a la vista.
    await page.keyboard.press('m');
    const options = page.getByTestId('opciones-de-lapicera');
    await expect(options.getByRole('radio', { name: 'Lapicera' })).toBeChecked();
    await dragOnCanvas(page, [200, 300], [500, 340]);
    await options.getByRole('radio', { name: 'Resaltador' }).click();
    await dragOnCanvas(page, [200, 400], [500, 400]);
    await expect(page.getByRole('row', { name: 'Trazo' })).toHaveCount(1);
    await expect(page.getByRole('row', { name: 'Resaltado' })).toHaveCount(1);

    // El borrador se lleva los dos de una pasada; deshacer los devuelve.
    await options.getByRole('radio', { name: 'Borrador' }).click();
    await dragOnCanvas(page, [350, 260], [352, 440]);
    await expect(page.getByRole('row', { name: 'Trazo' })).toHaveCount(0);
    await expect(page.getByRole('row', { name: 'Resaltado' })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByRole('row', { name: 'Trazo' })).toHaveCount(1);

    // E: el sello elegido queda guardado donde se hace clic.
    await page.keyboard.press('e');
    await page.getByTestId('selector-de-sello').getByRole('radio', { name: 'Idea' }).click();
    await canvas(page).click({ position: { x: 600, y: 200 } });
    await expect(page.getByRole('row', { name: /^Sello/ })).toHaveCount(1);
    errors.check();
  });
});
