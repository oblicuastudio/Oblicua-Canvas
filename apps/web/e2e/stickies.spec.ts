import { expect, test } from '@playwright/test';
import { canvas, collectErrors, openEditor } from './helpers';

/** Notas adhesivas de la Pizarra (W2, ADR 0063). */
test.describe('notas adhesivas', () => {
  test('crear, escribir, la siguiente con Ctrl/⌘+Enter y cambiar el color', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await page.getByRole('radio', { name: 'Pizarra' }).click();
    // En Diseño no hay notas; en Pizarra, sí.
    await expect(page.getByRole('radio', { name: 'Nota adhesiva' })).toBeVisible();

    await canvas(page).click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('s');
    await canvas(page).click({ position: { x: 200, y: 200 } });
    await page.keyboard.type('Repetir el último pedido');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.keyboard.type('Promos cerca de casa');
    await page.keyboard.press('Escape');

    const notes = page.getByRole('row', { name: 'Nota' });
    await expect(notes).toHaveCount(2);
    // Al terminar de escribir queda elegida la nota, con su barra de colores.
    const pink = page.getByRole('radio', { name: 'Rosa' });
    await pink.click();
    await expect(pink).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Amarillo' })).not.toBeChecked();

    // Deshacer vuelve al amarillo.
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByRole('radio', { name: 'Amarillo' })).toBeChecked();
    errors.check();
  });
});
