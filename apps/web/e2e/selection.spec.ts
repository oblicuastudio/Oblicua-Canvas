import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Seleccionar lo igual, invertir y copiar y pegar propiedades (H33, ADR 0049). */
test.describe('selección y propiedades', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  const field = (page: Page, name: string) =>
    page
      .getByRole('complementary', { name: 'Propiedades' })
      .getByRole('textbox', { name, exact: true });

  async function runAction(page: Page, query: string) {
    await page.keyboard.press('ControlOrMeta+Slash');
    await page.keyboard.type(query);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Acciones rápidas' })).toHaveCount(0);
  }

  const selected = (page: Page, name: string) =>
    expect(layer(page, name)).toHaveAttribute('aria-selected', 'true');
  const notSelected = (page: Page, name: string) =>
    expect(layer(page, name)).toHaveAttribute('aria-selected', 'false');

  test('mismo relleno e invertir la selección', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await createWith(page, 'r', 260, 100);
    await createWith(page, 't', 420, 100);
    await page.keyboard.type('Hola');
    await page.keyboard.press('Escape');

    await layer(page, 'Rectángulo 1').click();
    await canvas(page).focus();
    await runAction(page, 'mismo relleno');
    await selected(page, 'Rectángulo 1');
    await selected(page, 'Rectángulo 2');
    await notSelected(page, 'Texto 1');

    await layer(page, 'Rectángulo 2').click();
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+Shift+a');
    await selected(page, 'Rectángulo 1');
    await selected(page, 'Texto 1');
    await notSelected(page, 'Rectángulo 2');
  });

  test('copiar y pegar propiedades con Ctrl/⌘+Alt+C y V, en un paso', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await createWith(page, 'o', 260, 100);

    await layer(page, 'Rectángulo 1').click();
    const opacity = field(page, 'Opacidad de la capa');
    await opacity.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('40');
    await page.keyboard.press('Tab');
    await expect(opacity).toHaveValue('40');

    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+Alt+c');
    await expect(page.getByText('Propiedades copiadas')).toBeVisible();

    await layer(page, 'Elipse 1').click();
    await expect(opacity).toHaveValue('100');
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+Alt+v');
    await expect(opacity).toHaveValue('40');

    await page.keyboard.press('ControlOrMeta+z');
    await expect(opacity).toHaveValue('100');
  });
});
