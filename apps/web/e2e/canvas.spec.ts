import { expect, type Locator, type Page, test } from '@playwright/test';

type RGB = [number, number, number];

/** Fondo de página por defecto (#1a1820) y gris de las formas nuevas (#d9d9d9). */
const BACKGROUND: RGB = [26, 24, 32];
const SHAPE: RGB = [217, 217, 217];

function canvas(page: Page): Locator {
  return page.getByRole('main', { name: 'Lienzo' });
}

async function openEditor(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
  await expect(canvas(page)).toHaveAttribute('data-ready', '');
}

/**
 * Color de un píxel del lienzo, tomado de una captura de la pantalla (el contenido de un
 * lienzo WebGL no se puede leer después de presentarlo).
 */
async function pixel(page: Page, x: number, y: number): Promise<RGB> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('El lienzo no está en pantalla');
  const shot = await page.screenshot({ clip: { x: box.x + x, y: box.y + y, width: 1, height: 1 } });
  return page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const surface = document.createElement('canvas');
    surface.width = 1;
    surface.height = 1;
    const context = surface.getContext('2d');
    if (!context) throw new Error('Sin contexto 2D');
    context.drawImage(bitmap, 0, 0);
    const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as RGB;
  }, shot.toString('base64'));
}

/** Espera a que el píxel tenga (aproximadamente) ese color. */
async function expectPixel(page: Page, x: number, y: number, color: RGB): Promise<void> {
  await expect
    .poll(async () => {
      const actual = await pixel(page, x, y);
      return actual.every((channel, i) => Math.abs(channel - (color[i] as number)) <= 8);
    })
    .toBe(true);
}

/** Crea una forma con su atajo y un clic en el lienzo. */
async function createWith(page: Page, shortcut: string, x: number, y: number): Promise<void> {
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(shortcut);
  await canvas(page).click({ position: { x, y } });
}

const zoom = (page: Page) => page.getByTestId('zoom');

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
      page.getByRole('list', { name: 'Capas de la página' }).getByRole('button'),
    ).toHaveCount(1);

    // Con el lienzo enfocado y sin selección, las flechas también desplazan.
    await canvas(page).focus();
    await page.keyboard.press('ArrowRight');
    await expectPixel(page, 135 - 48, 145, SHAPE);
    await expectPixel(page, 135 + 60, 145, BACKGROUND);
  });
});
