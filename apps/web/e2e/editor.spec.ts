import { expect, type Page, test } from '@playwright/test';
import { mainMenu } from './helpers';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

test.describe('estructura del editor', () => {
  test('carga en español, sin errores y con las regiones accesibles', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/?editor');

    await expect(page).toHaveTitle('Sin título — Oblicua Canvas');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Oblicua Canvas' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Herramientas del lienzo' })).toBeVisible();
    await expect(page.getByRole('toolbar', { name: 'Herramientas' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Capas' })).toBeVisible();
    await expect(page.getByRole('main', { name: 'Lienzo' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Propiedades' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();
    expect(errors).toEqual([]);
  });
});

test.describe('herramientas', () => {
  test('se eligen con atajos de una tecla', async ({ page }) => {
    await page.goto('/?editor');
    await page.getByRole('main', { name: 'Lienzo' }).click();

    await page.keyboard.press('r');
    await expect(
      page
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Rectángulo' }),
    ).toBeChecked();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Rectángulo' }),
    ).toBeChecked();

    await page.keyboard.press('t');
    await expect(page.getByRole('radio', { name: 'Texto' })).toBeChecked();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Rectángulo' }),
    ).not.toBeChecked();
  });

  test('se eligen con el puntero', async ({ page }) => {
    await page.goto('/?editor');
    await page.getByRole('radio', { name: 'Pluma' }).click();
    await expect(page.getByRole('radio', { name: 'Pluma' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Pluma' })).toBeChecked();
  });

  test('se recorren con el teclado dentro del grupo', async ({ page }) => {
    await page.goto('/?editor');
    await page.getByRole('radio', { name: 'Mover' }).focus();
    // La barra es horizontal (ADR 0062): se recorre con las flechas a los costados.
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Marco' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByRole('radio', { name: 'Marco' })).toBeChecked();
  });
});

test.describe('idiomas', () => {
  test('cambia de idioma y lo recuerda al recargar', async ({ page }) => {
    await page.goto('/?editor');
    await mainMenu(page).click();
    await page.getByRole('menuitem', { name: 'Idioma' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    // El título es el nombre del documento: es contenido, no se traduce con la interfaz.
    await expect(page).toHaveTitle('Sin título — Oblicua Canvas');
    await expect(page.getByRole('complementary', { name: 'Layers' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Move' })).toBeChecked();

    await page.reload();
    await expect(page.getByRole('complementary', { name: 'Layers' })).toBeVisible();
  });

  test('las letras de la lista de idiomas no cambian la herramienta', async ({ page }) => {
    await page.goto('/?editor');
    await mainMenu(page).click();
    await page.getByRole('menuitem', { name: 'Idioma' }).click();
    await expect(page.getByRole('menu', { name: 'Idioma' })).toBeVisible();
    await page.keyboard.press('p');
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();
  });
});

test.describe('detección del idioma del navegador', () => {
  test.use({ locale: 'pt-BR' });

  test('usa portugués si el navegador lo prefiere', async ({ page }) => {
    await page.goto('/?editor');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await expect(page.getByRole('complementary', { name: 'Camadas' })).toBeVisible();
  });
});
