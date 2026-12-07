import { expect, type Page, test } from '@playwright/test';
import {
  canvas,
  collectErrors,
  createWith,
  expectPixel,
  layer,
  openEditor,
  pixel,
} from './helpers';

const field = (page: Page, name: string) =>
  page.getByRole('complementary').getByRole('textbox', { name, exact: true });

async function numberOf(page: Page, name: string): Promise<number> {
  return Number((await field(page, name).inputValue()).replace(',', '.'));
}

/**
 * Texto (H6): se dibuja con su fuente, el panel cambia su estilo y el tamaño automático se
 * mide con la fuente real. Solo usa fuentes incluidas: no depende de la red.
 */
test.describe('texto', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
    // Un marco blanco (en 100, 100, de 200 × 150) con un texto adentro.
    await createWith(page, 'f', 100, 100);
    await createWith(page, 't', 130, 130);
    // Un texto nuevo empieza vacío y en edición: se escribe y Esc termina.
    await page.keyboard.type('Texto');
    await page.keyboard.press('Escape');
    await expect(layer(page, 'Texto 1')).toHaveAttribute('aria-selected', 'true');
  });

  test.afterEach(() => {
    errors.check();
  });

  test('un texto nuevo se dibuja y mide su tamaño', async ({ page }) => {
    await expect.poll(() => numberOf(page, 'Alto')).toBe(22);
    expect(await numberOf(page, 'Ancho')).toBeGreaterThan(30);
    // Hay tinta negra dentro de la caja del texto, y el fondo del marco sigue blanco.
    await expect
      .poll(async () => {
        for (let x = 132; x < 165; x += 2) {
          const [r] = await pixel(page, x, 141);
          if (r < 100) return true;
        }
        return false;
      })
      .toBe(true);
    await expectPixel(page, 280, 230, [255, 255, 255]);
  });

  test('el panel cambia tamaño, estilo y fuente, y se deshace de a un paso', async ({ page }) => {
    await expect.poll(() => numberOf(page, 'Alto')).toBe(22);
    const width = await numberOf(page, 'Ancho');

    await field(page, 'Tamaño de la fuente').fill('32');
    await field(page, 'Tamaño de la fuente').press('Enter');
    await expect.poll(() => numberOf(page, 'Alto')).toBe(44);
    await expect.poll(() => numberOf(page, 'Ancho')).toBeGreaterThan(width * 1.8);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => numberOf(page, 'Alto')).toBe(22);

    await page.getByRole('button', { name: /Estilo de la fuente/ }).click();
    await page.getByRole('option', { name: 'ExtraBold' }).click();
    await expect.poll(() => numberOf(page, 'Ancho')).toBeGreaterThan(width);

    const font = page.getByRole('combobox', { name: 'Fuente' });
    await font.fill('Montse');
    await page.getByRole('option', { name: 'Montserrat Incluida' }).click();
    await expect(font).toHaveValue('Montserrat');
    await expect(page.getByText('Fuente no disponible')).toHaveCount(0);
  });

  test('tamaño automático, fijo y alineación', async ({ page }) => {
    const autoGroup = page.getByRole('radiogroup', { name: 'Tamaño automático' });
    await expect(autoGroup.getByRole('radio', { name: 'Ancho automático' })).toBeChecked();
    await autoGroup.getByRole('radio', { name: 'Tamaño fijo' }).click();
    await expect(autoGroup.getByRole('radio', { name: 'Tamaño fijo' })).toBeChecked();
    await field(page, 'Alto').fill('80');
    await field(page, 'Alto').press('Enter');
    await expect.poll(() => numberOf(page, 'Alto')).toBe(80);
    await page
      .getByRole('radiogroup', { name: 'Alineación vertical' })
      .getByRole('radio', { name: 'Texto abajo' })
      .click();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Alineación vertical' })
        .getByRole('radio', { name: 'Texto abajo' }),
    ).toBeChecked();
  });

  test('el nombre del marco lo elige; su fondo no lo elige', async ({ page }) => {
    // El nombre está arriba de la esquina del marco (100, 100).
    await canvas(page).click({ position: { x: 112, y: 92 } });
    await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'true');
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'false');
    // El fondo de un marco con contenido es como el vacío (se elige por su nombre).
    await canvas(page).click({ position: { x: 280, y: 230 } });
    await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'false');
    await expect(layer(page, 'Texto 1')).toHaveAttribute('aria-selected', 'false');
  });
});
