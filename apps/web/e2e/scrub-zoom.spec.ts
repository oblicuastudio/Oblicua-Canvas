import { expect, test } from '@playwright/test';
import { collectErrors, createWith, openEditor } from './helpers';

/** ADR 0078: arrastrar la etiqueta de un campo numérico y el zoom que se despliega. */
test.describe('campos y zoom', () => {
  test('arrastrar la R del radio lo cambia en un solo paso del historial', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 'r', 200, 200);
    const radius = page.getByRole('textbox', { name: 'Radio de las esquinas' });
    await expect(radius).toHaveValue('0');
    const handle = page.locator('.number-field__prefix', { hasText: 'R' }).first();
    const box = await handle.boundingBox();
    if (!box) throw new Error('No se ve la R del radio');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + box.width / 2 + i * 5, box.y + 5);
    await page.mouse.up();
    await expect(radius).toHaveValue('30');
    // Un solo deshacer vuelve al valor de antes de arrastrar (el rectángulo sigue ahí).
    await page.keyboard.press('ControlOrMeta+z');
    await expect(radius).toHaveValue('0');
    await expect(page.getByRole('row', { name: 'Rectángulo 1', exact: true })).toHaveCount(1);
    errors.check();
  });

  test('el zoom se despliega con alejar, acercar y ver todo, y se pliega al tocar afuera', async ({
    page,
  }) => {
    await openEditor(page);
    await page.getByTestId('zoom').click();
    const acercar = page.getByRole('button', { name: 'Acercar' });
    await expect(acercar).toBeVisible();
    await acercar.click();
    await expect(page.getByTestId('zoom')).toHaveText(/200|150|133|125/);
    await page.keyboard.press('Escape');
    await expect(acercar).toHaveCount(0);
  });
});

test.describe('nombre del archivo', () => {
  test('un clic en el nombre lo deja escribir y el logo vuelve al Inicio', async ({ page }) => {
    await page.goto('/?editor');
    await page.getByRole('button', { name: /^Renombrar el archivo/ }).click();
    const field = page.getByRole('textbox', { name: 'Nombre del archivo' });
    await field.fill('Mi landing');
    await field.press('Enter');
    await expect(
      page.getByRole('button', { name: 'Renombrar el archivo Mi landing' }),
    ).toBeVisible();
    await expect(page).toHaveTitle('Mi landing — Oblicua Canvas');
    // Esc cancela.
    await page.getByRole('button', { name: /^Renombrar el archivo/ }).click();
    await page.getByRole('textbox', { name: 'Nombre del archivo' }).fill('Otro');
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('button', { name: 'Renombrar el archivo Mi landing' }),
    ).toBeVisible();
    // El logo lleva al Inicio, donde aparece con su nombre nuevo.
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    await expect(page.getByRole('heading', { name: '¿Qué quieres crear hoy?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abrir Mi landing' })).toBeVisible();
  });
});
