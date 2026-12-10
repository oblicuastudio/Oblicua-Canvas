import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Buscar y reemplazar (H36, ADR 0052): Ctrl/⌘+F, como en Figma. */
test.describe('buscar y reemplazar', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  const panel = (page: Page) => page.getByRole('region', { name: 'Buscar y reemplazar' });
  const status = (page: Page) => panel(page).getByRole('status');

  async function writeText(page: Page, x: number, y: number, content: string) {
    await createWith(page, 't', x, y);
    await page.keyboard.type(content);
    await page.keyboard.press('Escape');
  }

  test('encuentra, recorre con Enter, reemplaza todo y se deshace en un paso', async ({ page }) => {
    await writeText(page, 100, 100, 'Hola mundo');
    await writeText(page, 100, 200, 'hola, hola');

    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+f');
    await expect(panel(page)).toBeVisible();
    await page.keyboard.type('hola');
    await expect(status(page)).toHaveText('3 resultados');

    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText('1 de 3');
    await expect(layer(page, 'Texto 1')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText('2 de 3');
    await expect(layer(page, 'Texto 2')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Shift+Enter');
    await expect(status(page)).toHaveText('1 de 3');

    // Distinguir mayúsculas deja solo "Hola".
    await panel(page).getByRole('button', { name: 'Distinguir mayúsculas' }).click();
    await page.getByRole('searchbox', { name: 'Buscar' }).fill('Hola');
    await expect(status(page)).toHaveText('1 resultado');
    await panel(page).getByRole('button', { name: 'Distinguir mayúsculas' }).click();
    await expect(status(page)).toHaveText('3 resultados');

    await panel(page).getByRole('button', { name: 'Mostrar reemplazar' }).click();
    await panel(page).getByRole('textbox', { name: 'Reemplazar con' }).fill('Chau');
    await panel(page).getByRole('button', { name: 'Reemplazar todo' }).click();
    await expect(page.getByText('Se reemplazaron 3 coincidencias')).toBeVisible();
    await expect(status(page)).toHaveText('Sin resultados');

    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+f');
    await expect(status(page)).toHaveText('3 resultados');
  });
});
