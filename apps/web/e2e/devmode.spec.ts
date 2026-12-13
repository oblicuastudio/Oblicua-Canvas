import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Modo desarrollador (H22): inspección, CSS, medidas y exportar, sin editar. */

const inspect = (page: Page) => page.getByRole('complementary', { name: 'Inspeccionar' });
// El modo desarrollador es la opción Desarrollo del selector de modos (ADR 0062).
const toggle = (page: Page) => page.getByRole('radio', { name: 'Desarrollo' });

async function twoRectangles(page: Page): Promise<void> {
  await openEditor(page);
  await createWith(page, 'r', 100, 100);
  await createWith(page, 'r', 320, 300);
  await expect(layer(page, 'Rectángulo 2')).toBeVisible();
  await layer(page, 'Rectángulo 1').click();
}

test.describe('modo desarrollador', () => {
  test('inspeccionar una capa: medidas, colores y CSS, sin poder editar', async ({ page }) => {
    const errors = collectErrors(page);
    await twoRectangles(page);
    await canvas(page).focus();
    await page.keyboard.press('Shift+D');
    await expect(toggle(page)).toBeChecked();
    await expect(inspect(page)).toContainText('Rectángulo 1');
    await expect(inspect(page)).toContainText('#d9d9d9');
    await expect(page.getByTestId('css')).toHaveText(
      'width: 100px;\nheight: 100px;\nbackground: #d9d9d9;',
    );

    // Solo Mover, Mano y Comentar; nada cambia el documento.
    await expect(
      page
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Rectángulo' }),
    ).toHaveCount(0);
    await canvas(page).focus();
    await page.keyboard.press('Delete');
    await page.keyboard.press('r');
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();

    // Al volver a Diseño se vuelve a editar.
    await page.getByRole('radio', { name: 'Diseño' }).click();
    await expect(toggle(page)).not.toBeChecked();
    await expect(page.getByRole('complementary', { name: 'Propiedades' })).toBeVisible();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Rectángulo' }),
    ).toBeVisible();
    errors.check();
  });

  test('medidas: en el modo desarrollador, y con Alt en el de diseño', async ({ page }) => {
    await twoRectangles(page);
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');
    const hoverSecond = async () => {
      await page.mouse.move(box.x + 340, box.y + 320);
      await page.mouse.move(box.x + 350, box.y + 330, { steps: 3 });
    };
    const measures = page.getByTestId('medidas');

    await hoverSecond();
    await expect(measures).toHaveCount(0);
    await page.keyboard.down('Alt');
    await hoverSecond();
    await expect(measures).toBeVisible();
    await page.keyboard.up('Alt');
    await expect(measures).toHaveCount(0);

    await page.keyboard.press('Shift+D');
    await hoverSecond();
    await expect(measures).toBeVisible();
    // Las dos capas de 100 × 100 empiezan en (100, 100) y (320, 300): 120 y 100 de distancia.
    await expect(measures.locator('.measure__label')).toHaveText(['120', '100']);
  });

  test('exportar desde el panel, sin tocar la configuración de la capa', async ({ page }) => {
    await twoRectangles(page);
    await toggle(page).click();
    const downloading = page.waitForEvent('download');
    await inspect(page).getByRole('button', { name: 'PNG 2×' }).click();
    expect((await downloading).suggestedFilename()).toBe('Rectángulo 1@2x.png');
  });

  test('el panel Inspeccionar no tiene fallas de accesibilidad graves', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe en la barra superior');
    await twoRectangles(page);
    await toggle(page).click();
    const results = await new AxeBuilder({ page })
      .exclude('canvas')
      .include('.editor__properties')
      .analyze();
    const serious = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    expect(serious).toEqual([]);
  });
});
