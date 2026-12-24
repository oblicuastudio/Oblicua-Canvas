import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import {
  BACKGROUND,
  canvas,
  collectErrors,
  createWith,
  dragOnCanvas,
  expectPixel,
  layer,
  openEditor,
  SHAPE,
} from './helpers';

const panel = (page: Page) => page.getByRole('complementary', { name: 'Propiedades' });
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });

/** Dos rectángulos de 100 × 100 en la misma fila, con 10 px entre ellos (x = 100 y x = 210). */
async function twoRectangles(page: Page): Promise<void> {
  await createWith(page, 'r', 100, 100);
  await createWith(page, 'r', 210, 100);
}

/** Elige una capa dentro de un marco con Ctrl/⌘ + clic en el lienzo. */
async function pickAt(page: Page, x: number, y: number): Promise<void> {
  await canvas(page).click({ position: { x, y }, modifiers: ['ControlOrMeta'] });
}

test.describe('auto-layout', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('Mayús+A envuelve la selección en un marco que la acomoda', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await createWith(page, 'r', 240, 100);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+a');

    // Horizontal y con el espacio que ya tenían: no se mueve nada.
    await expect(layer(page, 'Marco 1')).toBeVisible();
    await expect(field(page, 'Espacio entre elementos')).toHaveValue('40');
    await expectPixel(page, 150, 150, SHAPE);
    await expectPixel(page, 220, 150, BACKGROUND);
    await expectPixel(page, 290, 150, SHAPE);

    // Con las flechas cambia el orden.
    await pickAt(page, 290, 150);
    await expect(field(page, 'Posición X')).toHaveValue('240');
    await canvas(page).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(field(page, 'Posición X')).toHaveValue('100');
  });

  test('el espacio entre elementos del panel reacomoda y se deshace', async ({ page }) => {
    await twoRectangles(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+a');
    await expect(layer(page, 'Marco 1')).toBeVisible();

    const gap = field(page, 'Espacio entre elementos');
    await expect(gap).toHaveValue('10');
    await gap.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('30');
    await page.keyboard.press('Enter');
    await expectPixel(page, 215, 150, BACKGROUND);
    await expectPixel(page, 280, 150, SHAPE);

    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+z');
    await expectPixel(page, 215, 150, SHAPE);
  });

  test('arrastrar un hijo sobre el otro los reordena', async ({ page }) => {
    await twoRectangles(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+a');
    await pickAt(page, 260, 150);
    await expect(field(page, 'Posición X')).toHaveValue('210');
    await dragOnCanvas(page, [260, 150], [110, 150]);
    // Soltado a la izquierda del primero, pasa a ser el primero del auto-layout.
    await expect(field(page, 'Posición X')).toHaveValue('100');
    await pickAt(page, 260, 150);
    await expect(field(page, 'Posición X')).toHaveValue('210');
  });

  test('el espacio y los márgenes se arrastran en el lienzo, y un clic los escribe', async ({
    page,
  }) => {
    await twoRectangles(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+a');
    const gap = field(page, 'Espacio entre elementos');
    await expect(gap).toHaveValue('10');

    // La manija del espacio está en su centro: x = 205, y = 150.
    await dragOnCanvas(page, [205, 150], [235, 150]);
    await expect(gap).toHaveValue('40');
    await expectPixel(page, 225, 180, BACKGROUND);
    await expectPixel(page, 260, 180, SHAPE);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(gap).toHaveValue('10');

    // Un margen en cero tiene su manija apenas adentro del borde.
    await dragOnCanvas(page, [114, 150], [134, 150]);
    await panel(page).getByRole('button', { name: 'Márgenes independientes' }).click();
    await expect(field(page, 'Margen interno a la izquierda')).toHaveValue('20');
    await expect(field(page, 'Margen interno a la derecha')).toHaveValue('0');

    // Un clic sin arrastrar lleva al campo, listo para escribir.
    await canvas(page).click({ position: { x: 225, y: 150 } });
    await expect(gap).toBeFocused();
    await page.keyboard.type('25');
    await page.keyboard.press('Enter');
    await expect(gap).toHaveValue('25');
  });

  test('la dirección vertical apila los elementos', async ({ page }) => {
    await twoRectangles(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+a');
    await panel(page).getByRole('radio', { name: 'Vertical', exact: true }).click();
    // El segundo pasa debajo del primero: x = 100, y = 210.
    await expectPixel(page, 150, 260, SHAPE);
    await expectPixel(page, 350, 150, BACKGROUND);
    await pickAt(page, 150, 260);
    await expect(field(page, 'Posición X')).toHaveValue('100');
    await expect(field(page, 'Posición Y')).toHaveValue('210');
  });

  test('un hijo que llena el contenedor se estira', async ({ page }) => {
    await createWith(page, 'f', 100, 100);
    await page.keyboard.press('Shift+a');
    await expect(panel(page).getByRole('button', { name: 'Quitar el auto-layout' })).toBeVisible();
    // Un rectángulo dentro del marco: queda en el auto-layout.
    await createWith(page, 'r', 120, 120);
    await expect(field(page, 'Ancho')).toHaveValue('100');

    await panel(page)
      .getByRole('radiogroup', { name: 'Ajuste horizontal' })
      .getByRole('radio', { name: 'Llenar' })
      .click();
    await expect(field(page, 'Ancho')).toHaveValue('200');
    await expect(field(page, 'Alto')).toHaveValue('100');
  });

  test('una grilla: columnas por cantidad y alineación en la celda', async ({ page }) => {
    await createWith(page, 'f', 100, 100);
    await page.keyboard.press('Shift+a');
    await createWith(page, 'r', 120, 120);
    await page.keyboard.press('Shift+Enter');
    await panel(page).getByRole('radio', { name: 'Cuadrícula' }).click();
    const columns = field(page, 'Cantidad de columnas');
    await expect(columns).toHaveValue('2');
    await columns.fill('1');
    await columns.press('Enter');
    await expect(field(page, 'Ancho de las columnas')).toHaveValue('1fr');
    // El marco mide 200: en el centro de su única columna, x = 100 + (200 − 100) / 2.
    await panel(page).getByRole('button', { name: 'Arriba al centro' }).click();
    await pickAt(page, 200, 150);
    await expect(field(page, 'Posición X')).toHaveValue('150');
    // Un hijo de un auto-layout no se alinea suelto.
    await expect(
      panel(page).getByRole('button', { name: 'Alinear a la izquierda', exact: true }),
    ).toBeDisabled();
  });

  test('Alt+Mayús+A y el botón − quitan el auto-layout, el + lo vuelve a agregar', async ({
    page,
  }) => {
    await twoRectangles(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+a');
    await expect(field(page, 'Espacio entre elementos')).toBeVisible();

    await page.keyboard.press('Alt+Shift+a');
    await expect(field(page, 'Espacio entre elementos')).toHaveCount(0);
    // Los hijos se quedan donde estaban.
    await expectPixel(page, 260, 150, SHAPE);

    await panel(page).getByRole('button', { name: 'Agregar auto-layout' }).click();
    await expect(field(page, 'Espacio entre elementos')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Quitar el auto-layout' }).click();
    await expect(field(page, 'Espacio entre elementos')).toHaveCount(0);
    // Deshacer devuelve el auto-layout.
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Marco 1')).toBeVisible();
  });

  test('los hijos de un marco sin auto-layout tienen restricciones', async ({ page }) => {
    await createWith(page, 'f', 100, 100);
    await createWith(page, 'r', 120, 120);
    const region = panel(page).getByRole('region', { name: 'Restricciones', exact: true });
    await expect(region).toBeVisible();
    await region.getByRole('button', { name: /Restricción horizontal/ }).click();
    await page.getByRole('option', { name: 'Derecha', exact: true }).click();
    await expect(region.getByRole('button', { name: /Restricción horizontal/ })).toContainText(
      'Derecha',
    );
  });

  test('exportar a PDF descarga un archivo .pdf', async ({ page }) => {
    await createWith(page, 'r', 120, 120);
    await panel(page).getByRole('button', { name: 'Agregar una exportación' }).click();
    await panel(page)
      .getByRole('radiogroup', { name: 'Formato' })
      .getByRole('radio', { name: 'PDF' })
      .click();
    // El PDF no tiene escala.
    await expect(panel(page).getByRole('button', { name: /Escala/ })).toHaveCount(0);

    const downloading = page.waitForEvent('download');
    await panel(page).getByRole('button', { name: 'Exportar Rectángulo 1' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('Rectángulo 1.pdf');
    const bytes = readFileSync(await download.path());
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    await expect(page.locator('.statusbar__notice')).toHaveText('Exportados: 1');
  });
});
