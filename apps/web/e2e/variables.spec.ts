import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { canvas, createWith, expectPixel, layer, openEditor, type RGB, SHAPE } from './helpers';

/** Variables locales y estilos (H15), con el diálogo y el panel de propiedades de Figma. */

const RED: RGB = [255, 0, 0];
const BLUE: RGB = [0, 0, 255];
const GREEN: RGB = [0, 255, 0];

const fill = (page: Page) => page.getByRole('region', { name: 'Relleno', exact: true });
const variablesDialog = (page: Page) => page.getByRole('dialog', { name: 'Variables locales' });

/** Escribe un color HEX en el editor de color abierto y cierra su popover. */
async function typeHex(page: Page, hex: string): Promise<void> {
  const input = page.getByRole('textbox', { name: 'Color en hexadecimal' });
  await input.fill(hex);
  await input.press('Enter');
  await page.keyboard.press('Escape');
  await expect(input).toBeHidden();
}

/** Abre "Variables locales" (con nada seleccionado), crea una colección con "Color 1" rojo. */
async function createRedVariable(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Variables locales' }).click();
  const dialog = variablesDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Crear colección' }).click();
  await dialog.getByRole('button', { name: 'Crear variable' }).click();
  await page.getByRole('menuitem', { name: 'Color', exact: true }).click();
  await dialog.getByRole('button', { name: /editar Color 1 en Modo 1/ }).click();
  await typeHex(page, '#FF0000');
  await expect(
    dialog.getByRole('button', { name: /#FF0000, editar Color 1 en Modo 1/ }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dialog).toBeHidden();
}

/** Vincula el relleno de la capa elegida a "Color 1". */
async function bindFill(page: Page): Promise<void> {
  await fill(page)
    .getByRole('button', { name: /Vincular a una variable/ })
    .click();
  await page.getByRole('button', { name: 'Color 1', exact: true }).click();
  await expect(fill(page).getByRole('button', { name: /Color 1, editar Relleno 1/ })).toBeVisible();
}

test.describe('variables y estilos', () => {
  test('una variable de color vincula el relleno de una forma', async ({ page }) => {
    await openEditor(page);
    await createRedVariable(page);

    await createWith(page, 'r', 100, 100);
    await expectPixel(page, 150, 150, SHAPE);
    await bindFill(page);
    await expectPixel(page, 150, 150, RED);

    // Cambiar el valor de la variable cambia la forma; desvincular la deja como estaba.
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.getByRole('button', { name: 'Variables locales' }).click();
    await variablesDialog(page)
      .getByRole('button', { name: /editar Color 1 en Modo 1/ })
      .click();
    await typeHex(page, '#00FF00');
    await variablesDialog(page).getByRole('button', { name: 'Cerrar' }).click();
    await expectPixel(page, 150, 150, GREEN);

    await layer(page, 'Rectángulo 1').click();
    await fill(page)
      .getByRole('button', { name: /Vincular a una variable/ })
      .click();
    await page.getByRole('button', { name: 'Desvincular', exact: true }).click();
    await expect(
      fill(page).getByRole('button', { name: /#00FF00, editar Relleno 1/ }),
    ).toBeVisible();
    await expectPixel(page, 150, 150, GREEN);
  });

  test('un modo nuevo cambia el color según el marco', async ({ page }) => {
    await openEditor(page);
    await createRedVariable(page);

    // Un segundo modo con el azul.
    await page.getByRole('button', { name: 'Variables locales' }).click();
    const dialog = variablesDialog(page);
    await dialog.getByRole('button', { name: 'Agregar modo' }).click();
    await expect(dialog.getByRole('textbox', { name: 'Nombre del modo Modo 2' })).toBeVisible();
    await dialog.getByRole('button', { name: /editar Color 1 en Modo 2/ }).click();
    await typeHex(page, '#0000FF');
    await dialog.getByRole('button', { name: 'Cerrar' }).click();

    // Un rectángulo adentro de un marco, vinculado a la variable.
    await createWith(page, 'f', 100, 100);
    await createWith(page, 'r', 120, 120);
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await bindFill(page);
    await expectPixel(page, 170, 170, RED);

    // El marco usa el segundo modo: lo de adentro se vuelve azul.
    await layer(page, 'Marco 1').click();
    const frame = page.getByRole('region', { name: 'Capa', exact: true });
    await frame.getByRole('button', { name: /Modo de Colección 1/ }).click();
    await page.getByRole('option', { name: 'Modo 2', exact: true }).click();
    await expectPixel(page, 170, 170, BLUE);

    // Y "Automático" vuelve al modo por defecto.
    await frame.getByRole('button', { name: /Modo de Colección 1/ }).click();
    await page.getByRole('option', { name: /Automático/ }).click();
    await expectPixel(page, 170, 170, RED);
  });

  test('un estilo de relleno se crea de una forma y se aplica a otra', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 100, 100);
    await fill(page)
      .getByRole('button', { name: /editar Relleno 1/ })
      .click();
    await typeHex(page, '#00FF00');
    await expectPixel(page, 150, 150, GREEN);

    await fill(page).getByRole('button', { name: 'Estilos de Relleno' }).click();
    await page.getByRole('button', { name: 'Crear estilo' }).click();
    await expect(
      fill(page).getByRole('button', { name: 'Desvincular el estilo Estilo 1' }),
    ).toBeVisible();

    // La otra forma es gris hasta que se le aplica el estilo.
    await createWith(page, 'r', 300, 100);
    await expectPixel(page, 350, 150, SHAPE);
    await fill(page).getByRole('button', { name: 'Estilos de Relleno' }).click();
    await page.getByRole('button', { name: 'Estilo 1', exact: true }).click();
    await expectPixel(page, 350, 150, GREEN);
    await expect(
      fill(page).getByRole('button', { name: 'Desvincular el estilo Estilo 1' }),
    ).toBeVisible();

    // Desvincular conserva el color.
    await fill(page).getByRole('button', { name: 'Desvincular el estilo Estilo 1' }).click();
    await expect(
      fill(page).getByRole('button', { name: /#00FF00, editar Relleno 1/ }),
    ).toBeVisible();
    await expectPixel(page, 350, 150, GREEN);

    // Sin selección, la página lista el estilo y deja renombrarlo y borrarlo.
    await canvas(page).click({ position: { x: 5, y: 5 } });
    const styles = page.getByRole('region', { name: 'Estilos locales' });
    const name = styles.getByRole('textbox', { name: 'Nombre del estilo Estilo 1' });
    await name.fill('Verde');
    await name.press('Enter');
    await expect(styles.getByRole('textbox', { name: 'Nombre del estilo Verde' })).toBeVisible();
    await styles.getByRole('button', { name: 'Eliminar el estilo Verde' }).click();
    await expect(styles).toBeHidden();
  });

  test('un número de variable vincula la opacidad y se puede quitar', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'Variables locales' }).click();
    const dialog = variablesDialog(page);
    await dialog.getByRole('button', { name: 'Crear colección' }).click();
    await dialog.getByRole('button', { name: 'Crear variable' }).click();
    await page.getByRole('menuitem', { name: 'Número', exact: true }).click();
    const value = dialog.getByRole('textbox', { name: 'Número 1 en Modo 1' });
    await value.fill('0,5');
    await value.press('Enter');
    await expect(value).toHaveValue('0,5');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await createWith(page, 'r', 100, 100);
    const layerSection = page.getByRole('region', { name: 'Capa', exact: true });
    await layerSection.getByRole('button', { name: /Vincular a una variable: Opacidad/ }).click();
    await page.getByRole('button', { name: /Número 1/ }).click();
    await expect(layerSection.getByRole('button', { name: /Número 1, Vincular/ })).toBeVisible();
    await expect(layerSection.getByRole('textbox', { name: 'Opacidad de la capa' })).toBeHidden();
    // La mitad de gris sobre el fondo de la página.
    await expectPixel(page, 150, 150, [122, 120, 125]);

    await layerSection.getByRole('button', { name: /Número 1, Vincular/ }).click();
    await page.getByRole('button', { name: 'Desvincular', exact: true }).click();
    await expect(layerSection.getByRole('textbox', { name: 'Opacidad de la capa' })).toHaveValue(
      '50',
    );
  });
  test('el diálogo y los controles de variables no tienen fallas de accesibilidad graves', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe (como en accessibility.spec)');
    await openEditor(page);
    await page.getByRole('button', { name: 'Variables locales' }).click();
    const dialog = variablesDialog(page);
    await dialog.getByRole('button', { name: 'Crear colección' }).click();
    for (const type of ['Color', 'Número', 'Texto', 'Booleano']) {
      await dialog.getByRole('button', { name: 'Crear variable' }).click();
      await page.getByRole('menuitem', { name: type, exact: true }).click();
    }
    await dialog.getByRole('button', { name: 'Agregar modo' }).click();
    await expect(dialog.getByRole('checkbox', { name: 'Booleano 1 en Modo 2' })).toBeVisible();
    const violations = async (include?: string) => {
      let builder = new AxeBuilder({ page }).exclude('canvas');
      if (include) builder = builder.include(include);
      const results = await builder.analyze();
      return results.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    };
    expect(await violations('[role="dialog"]')).toEqual([]);
    await dialog.getByRole('button', { name: 'Cerrar' }).click();

    await createWith(page, 'r', 100, 100);
    await fill(page).getByRole('button', { name: 'Estilos de Relleno' }).click();
    await page.getByRole('button', { name: 'Crear estilo' }).click();
    expect(await violations('.properties')).toEqual([]);
  });
});
