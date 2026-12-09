import { expect, type Page, test } from '@playwright/test';

async function openEditor(page: Page): Promise<void> {
  await page.goto('/?editor');
  await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
  // Las herramientas trabajan sobre el lienzo: hay que esperar a que esté listo.
  await expect(page.getByRole('main', { name: 'Lienzo' })).toHaveAttribute('data-ready', '');
}

/** Elige una herramienta con su atajo y hace clic en el lienzo para crear la forma. */
async function createWith(page: Page, shortcut: string, x: number, y: number): Promise<void> {
  const canvas = page.getByRole('main', { name: 'Lienzo' });
  await canvas.click({ position: { x: 20, y: 20 } });
  await page.keyboard.press(shortcut);
  await canvas.click({ position: { x, y } });
}

const layer = (page: Page, name: string) =>
  page
    .getByRole('treegrid', { name: 'Capas de la página' })
    .getByRole('row', { name, exact: true });

test.describe('documento local', () => {
  test('crea formas con un clic y las conserva al recargar', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();

    await createWith(page, 'o', 200, 160);
    await expect(layer(page, 'Elipse 1')).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');

    await page.reload();
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    await expect(layer(page, 'Elipse 1')).toBeVisible();
  });

  test('deshace, rehace y elimina con el teclado', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'f', 100, 100);
    await expect(layer(page, 'Marco 1')).toBeVisible();

    await page.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Marco 1')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(layer(page, 'Marco 1')).toBeVisible();

    await layer(page, 'Marco 1').click();
    await page.keyboard.press('Delete');
    await expect(layer(page, 'Marco 1')).toHaveCount(0);
  });

  test('dos pestañas del mismo documento se mantienen iguales', async ({ page, context }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');

    const second = await context.newPage();
    await openEditor(second);
    await expect(layer(second, 'Rectángulo 1')).toBeVisible();

    await createWith(second, 'o', 220, 160);
    await expect(layer(page, 'Elipse 1')).toBeVisible();

    await createWith(page, 't', 60, 260);
    await expect(layer(second, 'Texto 1')).toBeVisible();
  });
});
