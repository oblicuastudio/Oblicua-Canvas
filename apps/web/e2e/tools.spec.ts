import { expect, test } from '@playwright/test';
import {
  BACKGROUND,
  canvas,
  collectErrors,
  dragOnCanvas,
  expectPixel,
  layer,
  openEditor,
  SHAPE,
} from './helpers';

/** Un documento nuevo está vacío y la vista empieza en el origen al 100 %: lienzo = página. */
test.describe('herramientas', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('crear arrastrando, elegir con un clic y deseleccionar en el vacío', async ({ page }) => {
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [220, 160]);
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();
    await expectPixel(page, 210, 150, SHAPE);
    await expectPixel(page, 230, 150, BACKGROUND);

    await canvas(page).click({ position: { x: 400, y: 400 } });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'false');
    await canvas(page).click({ position: { x: 150, y: 130 } });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
  });

  test('mover arrastrando y deshacerlo en un solo paso', async ({ page }) => {
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [200, 200]);
    await dragOnCanvas(page, [150, 150], [250, 270]);
    await expectPixel(page, 290, 310, SHAPE);
    await expectPixel(page, 120, 120, BACKGROUND);
    await page.keyboard.press('ControlOrMeta+z');
    await expectPixel(page, 120, 120, SHAPE);
    await expectPixel(page, 290, 310, BACKGROUND);
  });

  test('redimensionar con la manija y rotar desde afuera de una esquina', async ({ page }) => {
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [300, 140]);
    // Manija inferior derecha: de 200 × 40 a 250 × 90.
    await dragOnCanvas(page, [300, 140], [350, 190]);
    await expectPixel(page, 340, 180, SHAPE);

    // Rotar 90° (con Mayús, en pasos de 15°) alrededor del centro (225, 145).
    await dragOnCanvas(page, [362, 202], [168, 282], ['Shift']);
    await expectPixel(page, 225, 255, SHAPE);
    await expectPixel(page, 330, 145, BACKGROUND);
  });

  test('el rectángulo de selección elige lo que toca', async ({ page }) => {
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [150, 150]);
    await page.keyboard.press('o');
    await dragOnCanvas(page, [250, 100], [300, 150]);
    await dragOnCanvas(page, [50, 50], [270, 120]);
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(layer(page, 'Elipse 1')).toHaveAttribute('aria-selected', 'true');
  });

  test('las guías ajustan al borde de otro objeto', async ({ page }) => {
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [200, 200]);
    await page.keyboard.press('r');
    await dragOnCanvas(page, [300, 300], [350, 350]);
    // Se lleva el borde izquierdo a x = 103: se ajusta a 100, el borde del otro.
    await dragOnCanvas(page, [325, 325], [128, 325]);
    // Se mira lejos de las manijas de la selección, que están en los bordes y las esquinas.
    await expectPixel(page, 101, 310, SHAPE);
    await expectPixel(page, 98, 310, BACKGROUND);
  });

  test('empujar con las flechas, duplicar y copiar y pegar', async ({ page }) => {
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [150, 150]);
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('ArrowRight');
    // De 100 a 111: se mira lejos de las manijas (bordes y esquinas).
    await expectPixel(page, 158, 110, SHAPE);
    await expectPixel(page, 105, 110, BACKGROUND);

    await page.keyboard.press('ControlOrMeta+d');
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(2);
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(3);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(2);

    // Alt + arrastrar deja el original y mueve una copia.
    await dragOnCanvas(page, [130, 125], [130, 300], ['Alt']);
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(3);
    await expectPixel(page, 130, 125, SHAPE);
    await expectPixel(page, 130, 300, SHAPE);
  });

  test('selección profunda con doble clic y navegación de capas con el teclado', async ({
    page,
  }) => {
    await page.keyboard.press('f');
    await dragOnCanvas(page, [50, 50], [350, 300]);
    await page.keyboard.press('r');
    await dragOnCanvas(page, [100, 100], [160, 160]);
    // El rectángulo quedó dentro del marco.
    await canvas(page).click({ position: { x: 400, y: 400 } });
    await canvas(page).click({ position: { x: 130, y: 130 } });
    await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'true');
    await canvas(page).dblclick({ position: { x: 130, y: 130 } });
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Shift+Enter');
    await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
  });

  test('Enter crea la forma de la herramienta activa en el centro de la vista', async ({
    page,
  }) => {
    await canvas(page).focus();
    await page.keyboard.press('o');
    await page.keyboard.press('Enter');
    await expect(layer(page, 'Elipse 1')).toHaveAttribute('aria-selected', 'true');
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');
    await expectPixel(page, Math.round(box.width / 2), Math.round(box.height / 2), SHAPE);
  });

  test('el diálogo de atajos se abre con Ctrl/⌘+Mayús+? y con su botón', async ({ page }) => {
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+Shift+Slash');
    const dialog = page.getByRole('dialog', { name: 'Atajos de teclado' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Ver la selección')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Atajos de teclado' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
