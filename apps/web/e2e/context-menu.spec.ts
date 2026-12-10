import { expect, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Menú contextual (H34, ADR 0050): clic derecho en el lienzo, en las capas y con Mayús+F10. */
test.describe('menú contextual', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  const menu = (page: import('@playwright/test').Page) =>
    page.getByRole('menu', { name: 'Menú contextual' });
  const rows = (page: import('@playwright/test').Page) =>
    page.getByRole('treegrid', { name: 'Capas de la página' }).getByRole('row');

  test('clic derecho elige la capa, copia y pega aquí', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await canvas(page).click({ position: { x: 400, y: 400 } });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'false');

    await canvas(page).click({ position: { x: 150, y: 150 }, button: 'right' });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(menu(page)).toBeVisible();
    // Solo lo que se puede hacer: sin grupos ni instancias, no hay "Desagrupar".
    await expect(menu(page).getByRole('menuitem', { name: 'Desagrupar' })).toHaveCount(0);
    await menu(page)
      .getByRole('menuitem', { name: /^Copiar (Ctrl|⌘)/ })
      .click();
    await expect(menu(page)).toHaveCount(0);

    await canvas(page).click({ position: { x: 500, y: 300 }, button: 'right' });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'false');
    await menu(page)
      .getByRole('menuitem', { name: /^Pegar aquí/ })
      .click();
    await expect(rows(page)).toHaveCount(2);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(rows(page)).toHaveCount(1);
  });

  test('Mayús+F10 abre el menú de la selección y se maneja con el teclado', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await canvas(page).focus();
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.type('Agrupar');
    await page.keyboard.press('Enter');
    await expect(menu(page)).toHaveCount(0);
    await expect(layer(page, 'Grupo')).toBeVisible();
  });

  test('clic derecho en una capa del panel', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await createWith(page, 'o', 300, 100);
    await layer(page, 'Rectángulo 1').click({ button: 'right' });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await menu(page)
      .getByRole('menuitem', { name: /^Ocultar o mostrar/ })
      .click();
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Mostrar Rectángulo 1' })).toBeVisible();
  });
});
