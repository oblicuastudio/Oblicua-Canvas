import { expect, type Page, test } from '@playwright/test';
import { canvas, createWith, expectPixel, layer, openEditor, SHAPE } from './helpers';

/** Componentes e instancias (H13), con los atajos y el panel de Figma. */

const WHITE: [number, number, number] = [255, 255, 255];

/** Un marco de 200 × 150 en (100, 100) con un rectángulo adentro en (120, 120). */
async function frameWithRectangle(page: Page): Promise<void> {
  await openEditor(page);
  await createWith(page, 'f', 100, 100);
  await createWith(page, 'r', 120, 120);
  await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
  await layer(page, 'Marco 1').click();
  await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'true');
}

test.describe('componentes', () => {
  test('crear un componente y una instancia, que sigue los cambios', async ({ page }) => {
    await frameWithRectangle(page);
    await page.keyboard.press('ControlOrMeta+Alt+KeyK');
    const section = page.getByRole('region', { name: 'Componente' });
    await expect(section).toBeVisible();
    await section.getByRole('button', { name: 'Crear una instancia' }).click();
    await expect(page.getByRole('region', { name: 'Instancia' })).toBeVisible();
    // La instancia queda a la derecha del componente (200 + 40 px).
    await expectPixel(page, 380, 140, SHAPE);

    // Borrar el rectángulo del componente lo saca de la instancia.
    await canvas(page).click({ position: { x: 150, y: 150 }, modifiers: ['ControlOrMeta'] });
    await canvas(page).focus();
    await page.keyboard.press('Delete');
    await expectPixel(page, 380, 140, WHITE);
    await page.keyboard.press('ControlOrMeta+z');
    await expectPixel(page, 380, 140, SHAPE);
  });

  test('duplicar un componente crea una instancia; desacoplarla la vuelve un marco', async ({
    page,
  }) => {
    await frameWithRectangle(page);
    await page.keyboard.press('ControlOrMeta+Alt+KeyK');
    await expect(page.getByRole('region', { name: 'Componente' })).toBeVisible();
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+d');
    const instance = page.getByRole('region', { name: 'Instancia' });
    await expect(instance).toBeVisible();
    await expect(instance.getByRole('button', { name: 'Restablecer los cambios' })).toBeDisabled();
    await instance.getByRole('button', { name: 'Desacoplar' }).click();
    await expect(page.getByRole('region', { name: 'Instancia' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Componente' })).toHaveCount(0);
  });

  test('dentro de una instancia no se puede borrar una capa', async ({ page }) => {
    await frameWithRectangle(page);
    await page.keyboard.press('ControlOrMeta+Alt+KeyK');
    await page.getByRole('button', { name: 'Crear una instancia' }).click();
    await expect(page.getByRole('region', { name: 'Instancia' })).toBeVisible();
    // Elegir el rectángulo de la instancia con Ctrl/⌘+clic (dentro de marcos).
    await canvas(page).click({ position: { x: 380, y: 140 }, modifiers: ['ControlOrMeta'] });
    await canvas(page).focus();
    await page.keyboard.press('Delete');
    await expectPixel(page, 380, 140, SHAPE);
  });
});
