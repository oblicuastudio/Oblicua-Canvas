import { expect, type Page, test } from '@playwright/test';
import { BACKGROUND, canvas, createWith, expectPixel, layer, openEditor, SHAPE } from './helpers';

/**
 * Máscaras, operaciones booleanas vivas y el balde (H12): con atajos de Figma, el panel y
 * comprobando lo que se dibuja.
 */

/** Dos rectángulos de 100 × 100: uno en (100, 100) y otro en (150, 150), los dos elegidos. */
async function twoRectangles(page: Page): Promise<void> {
  await openEditor(page);
  await createWith(page, 'r', 100, 100);
  await createWith(page, 'r', 150, 150);
  await canvas(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
  await expect(layer(page, 'Rectángulo 2')).toHaveAttribute('aria-selected', 'true');
}

test.describe('operaciones booleanas', () => {
  test('Alt+Mayús+S resta y el panel cambia la operación en vivo', async ({ page }) => {
    await twoRectangles(page);
    await page.keyboard.press('Alt+Shift+KeyS');
    await expect(layer(page, 'Resta')).toHaveAttribute('aria-selected', 'true');
    await expectPixel(page, 120, 120, SHAPE);
    await expectPixel(page, 175, 175, BACKGROUND);
    await expectPixel(page, 225, 225, BACKGROUND);

    const section = page.getByRole('region', { name: 'Operación booleana' });
    await expect(section.getByRole('button', { name: 'Resta' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await section.getByRole('button', { name: 'Unión' }).click();
    await expectPixel(page, 175, 175, SHAPE);
    await expectPixel(page, 225, 225, SHAPE);
    await section.getByRole('button', { name: 'Intersección' }).click();
    await expectPixel(page, 120, 120, BACKGROUND);
    await expectPixel(page, 175, 175, SHAPE);

    // Mover un hijo cambia el resultado (la operación está viva): deshacer vuelve atrás.
    await page.keyboard.press('ControlOrMeta+z');
    await expectPixel(page, 225, 225, SHAPE);
  });
});

test.describe('máscaras', () => {
  test('Ctrl/⌘+Alt+M agrupa y la capa de abajo recorta a la de arriba', async ({ page }) => {
    await twoRectangles(page);
    await page.keyboard.press('ControlOrMeta+Alt+KeyM');
    await expect(layer(page, 'Grupo de máscara')).toHaveAttribute('aria-selected', 'true');
    await expectPixel(page, 175, 175, SHAPE);
    await expectPixel(page, 225, 225, BACKGROUND);
    await expectPixel(page, 120, 120, BACKGROUND);
    // La máscara se elige en el panel de capas (desplegando el grupo si hace falta).
    const expand = page.getByRole('button', { name: 'Desplegar Grupo de máscara' });
    if (await expand.isVisible()) await expand.click();
    await layer(page, 'Rectángulo 1').click();
    await expect(page.getByRole('checkbox', { name: 'Usar como máscara' })).toBeChecked();
    await page.getByText('Usar como máscara').click();
    await expectPixel(page, 120, 120, SHAPE);
  });
});

test.describe('balde', () => {
  test('en la edición de puntos, B vacía y rellena la zona cerrada', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 100, 100);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+e');
    await page.keyboard.press('Enter');
    await page.keyboard.press('b');
    await canvas(page).click({ position: { x: 150, y: 150 } });
    await expectPixel(page, 150, 150, BACKGROUND);
    await canvas(page).click({ position: { x: 150, y: 150 } });
    await expectPixel(page, 150, 150, SHAPE);
  });
});
