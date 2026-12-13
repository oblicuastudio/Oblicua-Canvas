import { expect, test } from '@playwright/test';
import { canvas, collectErrors, openEditor } from './helpers';

/** Formas con texto de la Pizarra (W3, ADR 0064). */
test.describe('formas con texto', () => {
  test('elegir la forma, dibujarla, escribir y cambiar forma y relleno', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await page.getByRole('radio', { name: 'Pizarra' }).click();

    // Con la herramienta, las ocho formas a la vista; se elige el rombo.
    await page.getByRole('radio', { name: 'Forma con texto' }).click();
    const picker = page.getByTestId('selector-de-forma');
    await expect(picker.getByRole('radio')).toHaveCount(8);
    await picker.getByRole('radio', { name: 'Rombo' }).click();

    await canvas(page).click({ position: { x: 300, y: 260 } });
    await page.keyboard.type('¿Hay stock?');
    await page.keyboard.press('Escape');

    await expect(page.getByRole('row', { name: 'Forma' })).toHaveCount(1);
    // Queda elegida la forma, con su barra: el rombo marcado, y se cambia a nube.
    const shapes = page.getByRole('radiogroup', { name: 'Tipo de forma' });
    await expect(shapes.getByRole('radio', { name: 'Rombo' })).toBeChecked();
    await shapes.getByRole('radio', { name: 'Nube' }).click();
    await expect(shapes.getByRole('radio', { name: 'Nube' })).toBeChecked();

    const fills = page.getByRole('radiogroup', { name: 'Relleno de la forma' });
    await fills.getByRole('radio', { name: 'Verde' }).click();
    await expect(fills.getByRole('radio', { name: 'Verde' })).toBeChecked();

    // Deshacer vuelve al violeta.
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(fills.getByRole('radio', { name: 'Violeta' })).toBeChecked();

    // En la Pizarra, R dibuja un cuadrado (como en FigJam).
    await canvas(page).click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('r');
    await expect(picker.getByRole('radio', { name: 'Cuadrado' })).toBeChecked();
    errors.check();
  });
});
