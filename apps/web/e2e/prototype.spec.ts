import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Prototipado (H25): interacciones en el panel y la vista previa. */

const section = (page: Page) => page.getByRole('region', { name: 'Prototipo' });
const preview = (page: Page) => page.getByRole('dialog', { name: 'Vista previa del prototipo' });

async function twoScreens(page: Page): Promise<void> {
  await openEditor(page);
  await createWith(page, 'f', 60, 60);
  await createWith(page, 'f', 320, 60);
  await createWith(page, 'r', 80, 80);
  await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
  // Las interacciones están en el modo Prototipo (ADR 0062).
  await page.getByRole('radio', { name: 'Prototipo' }).click();
}

test.describe('prototipo', () => {
  test('un botón que lleva a otra pantalla, y volver', async ({ page }) => {
    const errors = collectErrors(page);
    await twoScreens(page);
    await section(page).getByRole('button', { name: 'Agregar una interacción' }).click();
    const first = section(page).getByRole('group', { name: 'Interacción 1' });
    await expect(first.getByRole('button', { name: /Destino de la interacción 1/ })).toContainText(
      'Marco 2',
    );
    await first.getByRole('button', { name: /Transición de la interacción 1/ }).click();
    await page.getByRole('option', { name: 'Empujar' }).click();

    // En Marco 2, un clic en el marco vuelve.
    await layer(page, 'Marco 2').click();
    await section(page).getByRole('button', { name: 'Agregar una interacción' }).click();
    await section(page)
      .getByRole('button', { name: /Acción de la interacción 1/ })
      .click();
    await page.getByRole('option', { name: 'Volver' }).click();

    // El prototipo empieza en Marco 1.
    await layer(page, 'Marco 1').click();
    await section(page).getByRole('button', { name: 'Empezar el prototipo aquí' }).click();
    await expect(
      section(page).getByRole('button', { name: 'El prototipo empieza aquí' }),
    ).toBeDisabled();

    await page.getByRole('button', { name: 'Presentar el prototipo' }).click();
    await expect(preview(page)).toContainText('Marco 1');
    await expect(preview(page).locator('.player__image').last()).toBeVisible();
    await preview(page).getByRole('button', { name: 'Rectángulo 1' }).click();
    await expect(preview(page).locator('header')).toContainText('Marco 2');
    await preview(page).getByRole('button', { name: 'Marco 2' }).click();
    await expect(preview(page).locator('header')).toContainText('Marco 1');

    await page.keyboard.press('Escape');
    await expect(preview(page)).toHaveCount(0);
    errors.check();
  });

  test('las interacciones viajan con el documento', async ({ page }) => {
    await twoScreens(page);
    await section(page).getByRole('button', { name: 'Agregar una interacción' }).click();
    await expect(page.locator('.statusbar__save')).toHaveText('Guardado en este dispositivo');
    await page.reload();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    // Al recargar se vuelve al modo Diseño; las interacciones se ven en Prototipo.
    await page.getByRole('radio', { name: 'Prototipo' }).click();
    await layer(page, 'Marco 1').click();
    await canvas(page).focus();
    await page.keyboard.press('Enter');
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(section(page).getByRole('group', { name: 'Interacción 1' })).toBeVisible();
  });
});
