import { expect, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Secciones y estado de página (formato 1.11, ADR 0060). */
test.describe('secciones', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('Mayús+S dibuja una sección que adopta el marco de adentro', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'f', 200, 200);
    await expect(layer(page, 'Marco 1')).toBeVisible();

    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Shift+s');
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('Sin lienzo');
    await page.mouse.move(box.x + 120, box.y + 120);
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + 300, { steps: 4 });
    await page.mouse.move(box.x + 560, box.y + 460, { steps: 4 });
    await page.mouse.up();

    await expect(layer(page, 'Sección 1')).toBeVisible();
    // El marco quedó dentro de la sección y un clic lo sigue eligiendo a él.
    await page.keyboard.press('Escape');
    await canvas(page).click({ position: { x: 260, y: 260 } });
    await expect(page.getByRole('row', { name: 'Marco 1', selected: true })).toBeVisible();

    // Deshacer quita la sección en un paso, con el marco en su lugar.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Sección 1')).toHaveCount(0);
    await expect(layer(page, 'Marco 1')).toBeVisible();
  });

  test('marcar el estado de una página', async ({ page }) => {
    await openEditor(page);
    await page.locator('.pages__row').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'En curso' }).click();
    await expect(page.locator('.pages__status')).toHaveText('En curso');
    await page.locator('.pages__row').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Sin estado' }).click();
    await expect(page.locator('.pages__status')).toHaveCount(0);
  });
});
