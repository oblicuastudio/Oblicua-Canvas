import { expect, test } from '@playwright/test';
import { canvas, collectErrors, createWith, fromMainMenu, layer, openEditor } from './helpers';

/** Acciones rápidas (H32, ADR 0048): buscar y ejecutar cualquier acción, como en Figma. */
test.describe('acciones rápidas', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  const palette = (page: import('@playwright/test').Page) =>
    page.getByRole('dialog', { name: 'Acciones rápidas' });

  test('Ctrl/⌘+/ abre, busca sin tildes y ejecuta con Enter', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await createWith(page, 'o', 300, 100);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+a');

    await page.keyboard.press('ControlOrMeta+Slash');
    await expect(palette(page)).toBeVisible();
    await page.keyboard.type('agrupar seleccion');
    await expect(palette(page).getByRole('menuitem').first()).toContainText('Agrupar la selección');
    await page.keyboard.press('Enter');
    await expect(palette(page)).toHaveCount(0);
    await expect(layer(page, 'Grupo')).toBeVisible();

    // La última acción aparece en "Recientes".
    await page.keyboard.press('ControlOrMeta+p');
    await expect(palette(page).getByRole('group', { name: 'Recientes' })).toContainText(
      'Agrupar la selección',
    );
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);
  });

  test('cambia de herramienta y avisa cuando no hay resultados', async ({ page }) => {
    await fromMainMenu(page, /^Acciones rápidas/);
    await page.keyboard.type('elipse');
    await page.keyboard.press('Enter');
    await expect(
      page
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Elipse' }),
    ).toBeChecked();

    await fromMainMenu(page, /^Acciones rápidas/);
    await page.keyboard.type('zzzz');
    await expect(palette(page).getByText('Sin resultados')).toBeVisible();
  });

  test('sin selección no ofrece acciones que la necesitan', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+Slash');
    await page.keyboard.type('alinear');
    await expect(palette(page).getByText('Sin resultados')).toBeVisible();
  });
});
