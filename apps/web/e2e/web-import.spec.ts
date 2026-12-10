import { expect, type Page, test } from '@playwright/test';
import { collectErrors, openEditor } from './helpers';

/**
 * Importar una página web (H37, ADR 0053). El servidor de sync de las pruebas corre en
 * desarrollo, así que puede abrir la propia máquina: se importa el Inicio del mismo editor.
 */
test.describe('importar una página web', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(async ({ page: _page }, info) => {
    // El 400 del servidor es lo que se prueba: el navegador lo anota como error de recurso.
    if (info.title !== 'avisa si la dirección no sirve') errors.check();
  });

  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Importar una página web' });

  async function openDialog(page: Page) {
    await page.getByRole('button', { name: 'Archivo' }).click();
    await page.getByRole('menuitem', { name: 'Importar una página web…' }).click();
    await expect(dialog(page)).toBeVisible();
  }

  test('avisa si la dirección no sirve', async ({ page }) => {
    await openDialog(page);
    await page.getByRole('textbox', { name: 'Dirección' }).fill('ftp://ejemplo.test');
    await dialog(page).getByRole('button', { name: 'Importar' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'Solo se pueden importar páginas http o https',
    );
  });

  test('importa una página como un marco con sus capas, en un paso', async ({ page }) => {
    test.setTimeout(150_000);
    await openDialog(page);
    await page.getByRole('textbox', { name: 'Dirección' }).fill('localhost:4173/');
    await dialog(page).getByRole('radio', { name: 'Celular (390)' }).click();
    await dialog(page).getByRole('button', { name: 'Importar' }).click();
    await expect(dialog(page)).toHaveCount(0, { timeout: 120_000 });

    const tree = page.getByRole('treegrid', { name: 'Capas de la página' });
    const frame = tree.getByRole('row', { name: /· 390$/ });
    await expect(frame).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('textbox', { name: 'Ancho', exact: true })).toHaveValue('390');

    await page.keyboard.press('ControlOrMeta+z');
    await expect(tree.getByRole('row')).toHaveCount(0);
  });
});
