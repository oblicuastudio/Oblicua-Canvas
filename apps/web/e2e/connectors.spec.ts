import { expect, test } from '@playwright/test';
import { canvas, collectErrors, dragOnCanvas, openEditor } from './helpers';

/** Conectores de la Pizarra (W4, ADR 0065). */
test.describe('conectores', () => {
  test('unir dos formas, cambiar la línea y crear conectada con el "+"', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await page.getByRole('radio', { name: 'Pizarra' }).click();

    // Dos formas: R y un clic, dos veces.
    await canvas(page).click({ position: { x: 5, y: 300 } });
    for (const x of [260, 620]) {
      await page.keyboard.press('r');
      await canvas(page).click({ position: { x, y: 300 } });
      await page.keyboard.press('Escape');
    }
    await expect(page.getByRole('row', { name: 'Forma' })).toHaveCount(2);

    // X y arrastrar de una a la otra.
    await page.keyboard.press('Escape');
    await page.keyboard.press('x');
    await dragOnCanvas(page, [260, 300], [620, 300]);
    await expect(page.getByRole('row', { name: 'Conector' })).toHaveCount(1);

    // Queda elegido, con su barra: en codo por defecto, se cambia a curva.
    const lines = page.getByRole('radiogroup', { name: 'Tipo de línea' });
    await expect(lines.getByRole('radio', { name: 'En codo' })).toBeChecked();
    await lines.getByRole('radio', { name: 'Curva' }).click();
    await expect(lines.getByRole('radio', { name: 'Curva' })).toBeChecked();

    // El "+" de una forma crea otra igual, conectada.
    await canvas(page).click({ position: { x: 260, y: 300 } });
    await page.getByRole('button', { name: 'Crear conectada abajo' }).click();
    await page.keyboard.type('Siguiente');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('row', { name: 'Forma' })).toHaveCount(3);
    await expect(page.getByRole('row', { name: 'Conector' })).toHaveCount(2);
    errors.check();
  });
});
