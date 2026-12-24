import { expect, type Page, test } from '@playwright/test';
import {
  canvas,
  collectErrors,
  createWith,
  dragOnCanvas,
  expectPixel,
  layer,
  openEditor,
  type RGB,
} from './helpers';

/** Guías de los marcos (ADR 0092): columnas, filas y cuadrícula. */
const panel = (page: Page) => page.getByRole('complementary', { name: 'Propiedades' });
const section = (page: Page) => panel(page).getByRole('region', { name: 'Guías', exact: true });
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });

/** El rojo al 10 % sobre el blanco del marco. */
const GUIDE: RGB = [255, 230, 230];
const WHITE: RGB = [255, 255, 255];

test.describe('guías de los marcos', () => {
  test('agregar columnas, cambiarlas, ocultarlas y que las capas se ajusten', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    // Un marco de 200 × 150 en (100, 100): 4 columnas de 30 con margen y espacio de 16.
    await createWith(page, 'f', 100, 100);
    await section(page).getByRole('button', { name: 'Agregar una guía' }).click();
    await expect(field(page, 'Cantidad de Guía 1')).toHaveValue('4');
    await expectPixel(page, 130, 230, GUIDE);
    await expectPixel(page, 108, 230, WHITE);

    // Al crear cerca de una columna, la forma empieza en su borde (x = 116).
    await createWith(page, 'r', 113, 110);
    await expect(field(page, 'Posición X')).toHaveValue('116');
    await field(page, 'Ancho').fill('20');
    await field(page, 'Ancho').press('Enter');
    await field(page, 'Alto').fill('20');
    await field(page, 'Alto').press('Enter');
    // Y al arrastrarla se pega al de la segunda (x = 162).
    await dragOnCanvas(page, [122, 120], [166, 160]);
    await expect(field(page, 'Posición X')).toHaveValue('162');

    // Mayús+G las oculta y las vuelve a mostrar.
    await canvas(page).focus();
    await page.keyboard.press('Shift+g');
    await expectPixel(page, 130, 230, WHITE);
    await page.keyboard.press('Shift+g');
    await expectPixel(page, 130, 230, GUIDE);

    // Dos columnas; después, filas.
    await expectPixel(page, 152, 230, WHITE);
    await layer(page, 'Marco 1').click();
    await field(page, 'Cantidad de Guía 1').fill('2');
    await field(page, 'Cantidad de Guía 1').press('Enter');
    await expectPixel(page, 152, 230, GUIDE);
    await section(page).getByRole('radio', { name: 'Filas' }).click();
    await expectPixel(page, 108, 150, GUIDE);

    // Con tamaño fijo aparece el alto de cada fila.
    await section(page).getByRole('button', { name: 'Editar Guía 1' }).click();
    const editor = page.getByRole('dialog', { name: 'Guía 1' });
    await expect(editor.getByRole('textbox', { name: 'Alto', exact: true })).toHaveCount(0);
    await editor.getByRole('radio', { name: 'Desde arriba' }).click();
    await expect(editor.getByRole('textbox', { name: 'Alto', exact: true })).toHaveValue('60');
    await page.keyboard.press('Escape');

    // Quedan guardadas, y quitarla se deshace.
    await page.reload();
    await layer(page, 'Marco 1').click();
    await expect(field(page, 'Cantidad de Guía 1')).toHaveValue('2');
    await section(page).getByRole('button', { name: 'Quitar Guía 1' }).click();
    await expect(field(page, 'Cantidad de Guía 1')).toHaveCount(0);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(field(page, 'Cantidad de Guía 1')).toHaveValue('2');
    errors.check();
  });

  test('las guías no salen en lo que se exporta', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'f', 100, 100);
    await section(page).getByRole('button', { name: 'Agregar una guía' }).click();
    await panel(page).getByRole('button', { name: 'Agregar una exportación' }).click();
    const downloading = page.waitForEvent('download');
    await panel(page).getByRole('button', { name: 'Exportar Marco 1' }).click();
    const { readFileSync } = await import('node:fs');
    const png = readFileSync(await (await downloading).path()).toString('base64');
    const colors = await page.evaluate(async (data) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
      const image = await createImageBitmap(blob);
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context?.drawImage(image, 0, 0);
      const pixels = context?.getImageData(0, 0, image.width, image.height).data ?? [];
      const found = new Set<string>();
      for (let i = 0; i < pixels.length; i += 4) found.add([...pixels.slice(i, i + 4)].join());
      return [...found];
    }, png);
    expect(colors).toEqual(['255,255,255,255']);
  });
});
