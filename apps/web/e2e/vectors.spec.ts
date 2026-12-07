import { expect, type Page, test } from '@playwright/test';
import {
  canvas,
  collectErrors,
  createWith,
  dragOnCanvas,
  expectPixel,
  layer,
  openEditor,
  SHAPE,
} from './helpers';

const field = (page: Page, name: string) =>
  page.getByRole('complementary').getByRole('textbox', { name, exact: true });
const numberOf = async (page: Page, name: string) => Number(await field(page, name).inputValue());

/** Un clic en el lienzo (relativo al lienzo). */
async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await canvas(page).click({ position: { x, y } });
}

/** Pluma, edición de puntos, aplanar y pegar SVG (H8). */
test.describe('vectores', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('la pluma dibuja un triángulo y cierra sobre el primer punto', async ({ page }) => {
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('p');
    await clickAt(page, 100, 100);
    await clickAt(page, 200, 100);
    await clickAt(page, 150, 180);
    await clickAt(page, 100, 100);
    await expect(layer(page, 'Vector 1')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();
    await expect.poll(() => numberOf(page, 'Ancho')).toBe(100);
    expect(await numberOf(page, 'Alto')).toBe(80);
  });

  test('la pluma con arrastre hace curvas; Enter termina una forma abierta', async ({ page }) => {
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('p');
    await clickAt(page, 100, 200);
    await dragOnCanvas(page, [200, 200], [200, 260]);
    await page.keyboard.press('Enter');
    await expect(layer(page, 'Vector 1')).toHaveAttribute('aria-selected', 'true');
    // La curva baja de los dos puntos: el vector es más alto que cero.
    await expect.poll(() => numberOf(page, 'Alto')).toBeGreaterThan(10);
    // Un deshacer saca el segundo punto (queda el vector con uno solo).
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => numberOf(page, 'Alto')).toBe(0);
  });

  test('editar puntos: Enter entra, arrastrar un punto lo mueve, Esc sale', async ({ page }) => {
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('p');
    await clickAt(page, 100, 100);
    await clickAt(page, 200, 100);
    await clickAt(page, 200, 200);
    await page.keyboard.press('Enter');
    await canvas(page).focus();
    await page.keyboard.press('Enter');
    await dragOnCanvas(page, [200, 200], [260, 240]);
    await expect.poll(() => numberOf(page, 'Ancho')).toBe(160);
    expect(await numberOf(page, 'Alto')).toBe(140);
    // Supr borra el punto elegido (el camino se acorta).
    await page.keyboard.press('Delete');
    await expect.poll(() => numberOf(page, 'Alto')).toBe(0);
    await page.keyboard.press('Escape');
    await expect(layer(page, 'Vector 1')).toHaveAttribute('aria-selected', 'true');
  });

  test('aplanar un rectángulo lo convierte en vector que se ve igual', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await expectPixel(page, 150, 150, SHAPE);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+e');
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(1);
    await expect(page.getByRole('complementary').getByText('Radios')).toHaveCount(0);
    await expectPixel(page, 150, 150, SHAPE);
  });

  test('pegar un SVG crea un vector', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit no deja copiar al portapapeles en las pruebas');
    // Se copia de verdad (desde un campo de la página) y se pega en el lienzo.
    await page.evaluate(() => {
      const field = document.createElement('textarea');
      field.id = 'svg-de-prueba';
      field.value = '<svg viewBox="0 0 40 40"><path d="M0 0 L40 0 L40 40 Z" fill="#d9d9d9"/></svg>';
      document.body.append(field);
      field.select();
    });
    await page.keyboard.press('ControlOrMeta+c');
    await page.evaluate(() => document.getElementById('svg-de-prueba')?.remove());
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(layer(page, 'Vector')).toHaveAttribute('aria-selected', 'true');
    expect(await numberOf(page, 'Ancho')).toBe(40);
  });
});
