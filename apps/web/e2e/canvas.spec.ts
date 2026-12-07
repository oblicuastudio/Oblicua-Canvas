import { expect, test } from '@playwright/test';
import { BACKGROUND, canvas, createWith, expectPixel, openEditor, SHAPE, zoom } from './helpers';

test.describe('lienzo', () => {
  let errors: string[] = [];

  test.beforeEach(({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('dibuja lo que se crea, en el lugar del clic', async ({ page }) => {
    await openEditor(page);
    await expectPixel(page, 150, 150, BACKGROUND);
    await createWith(page, 'r', 100, 100);
    // El rectángulo nuevo mide 100 × 100 y empieza en el punto del clic.
    await expectPixel(page, 150, 150, SHAPE);
    await expectPixel(page, 210, 150, BACKGROUND);
    await expect(canvas(page)).toHaveAttribute('data-backend', /webgl|cpu/);
  });

  test('borrar y deshacer se ven en el lienzo', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'o', 100, 100);
    await expectPixel(page, 150, 150, SHAPE);
    await page.keyboard.press('Delete');
    await expectPixel(page, 150, 150, BACKGROUND);
    await page.keyboard.press('ControlOrMeta+z');
    await expectPixel(page, 150, 150, SHAPE);
  });

  test('zoom con el teclado y con Ctrl + rueda', async ({ page }) => {
    await openEditor(page);
    await expect(zoom(page)).toHaveText('Zoom: 100 %');
    await canvas(page).focus();

    await page.keyboard.press('ControlOrMeta+=');
    await expect(zoom(page)).toHaveText('Zoom: 200 %');
    await page.keyboard.press('ControlOrMeta+-');
    await page.keyboard.press('ControlOrMeta+-');
    await expect(zoom(page)).toHaveText('Zoom: 50 %');
    await page.keyboard.press('Shift+Digit0');
    await expect(zoom(page)).toHaveText('Zoom: 100 %');

    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await expect(zoom(page)).not.toHaveText('Zoom: 100 %');
  });

  test('ajustar a la selección y a todo', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 40, 40);
    await page.keyboard.press('Shift+Digit2');
    // Un rectángulo de 100 × 100 ajustado a la vista queda bastante más grande que al 100 %.
    await expect(zoom(page)).not.toHaveText('Zoom: 100 %');
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');
    await expectPixel(page, Math.round(box.width / 2), Math.round(box.height / 2), SHAPE);

    await page.keyboard.press('Shift+Digit1');
    await expect(zoom(page)).toHaveText('Zoom: 100 %');
  });

  test('la Mano y las flechas desplazan la vista', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 100, 100);
    await expectPixel(page, 105, 105, SHAPE);
    await page.keyboard.press('Escape');

    // Con la Mano, arrastrar desplaza y el clic no crea nada.
    await page.keyboard.press('h');
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 330, box.y + 340, { steps: 5 });
    await page.mouse.up();
    await expectPixel(page, 105, 105, BACKGROUND);
    await expectPixel(page, 135, 145, SHAPE);
    await expect(
      page.getByRole('treegrid', { name: 'Capas de la página' }).getByRole('row'),
    ).toHaveCount(1);

    // Con el lienzo enfocado y sin selección, las flechas también desplazan.
    await canvas(page).focus();
    await page.keyboard.press('ArrowRight');
    await expectPixel(page, 135 - 48, 145, SHAPE);
    await expectPixel(page, 135 + 60, 145, BACKGROUND);
  });
});
