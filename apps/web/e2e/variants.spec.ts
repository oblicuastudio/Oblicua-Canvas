import { expect, type Page, test } from '@playwright/test';
import { canvas, createWith, expectPixel, layer, openEditor, SHAPE } from './helpers';

/** Variantes y propiedades de componente (H14), con el panel de Figma. */

const WHITE: [number, number, number] = [255, 255, 255];

/** Un marco de 200 × 150 en (100, 100) con un rectángulo adentro, ya convertido en componente. */
async function componentWithRectangle(page: Page): Promise<void> {
  await openEditor(page);
  await createWith(page, 'f', 100, 100);
  await createWith(page, 'r', 120, 120);
  await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
  await layer(page, 'Marco 1').click();
  await expect(layer(page, 'Marco 1')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ControlOrMeta+Alt+KeyK');
  await expect(page.getByRole('region', { name: 'Componente', exact: true })).toBeVisible();
}

/** Elige una opción de una lista desplegable por el nombre de su botón. */
async function choose(
  scope: ReturnType<Page['locator']>,
  page: Page,
  trigger: string | RegExp,
  option: string,
) {
  await scope.getByRole('button', { name: trigger }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('variantes', () => {
  test('agregar una variante arma un conjunto con dos variantes', async ({ page }) => {
    await componentWithRectangle(page);
    await page.getByRole('button', { name: 'Agregar variante' }).click();

    await expect(layer(page, 'Propiedad 1=Marco 1')).toBeVisible();
    await expect(layer(page, 'Propiedad 1=Variante 2')).toBeVisible();
    await expect(layer(page, 'Marco 1')).toBeVisible();

    // Elegir el conjunto muestra sus propiedades de variante y deja agregar otra.
    await layer(page, 'Marco 1').click();
    const set = page.getByRole('region', { name: 'Conjunto de componentes' });
    await expect(set).toBeVisible();
    await expect(set).toContainText('Propiedad 1');
    await expect(set).toContainText('Marco 1, Variante 2');
    await set.getByRole('button', { name: 'Agregar variante' }).click();
    await expect(layer(page, 'Propiedad 1=Variante 3')).toBeVisible();
  });

  test('una instancia cambia de variante desde su panel', async ({ page }) => {
    await componentWithRectangle(page);
    await page.getByRole('button', { name: 'Agregar variante' }).click();
    await expect(layer(page, 'Propiedad 1=Variante 2')).toBeVisible();

    // Vaciar la variante nueva: borrar su rectángulo (queda debajo de la primera variante).
    await canvas(page).click({ position: { x: 150, y: 320 }, modifiers: ['ControlOrMeta'] });
    await canvas(page).focus();
    await page.keyboard.press('Delete');

    // Una instancia de la primera variante.
    await layer(page, 'Propiedad 1=Marco 1').click();
    await page.getByRole('button', { name: 'Crear una instancia' }).click();
    const instance = page.getByRole('region', { name: 'Instancia' });
    await expect(instance).toBeVisible();
    await expectPixel(page, 380, 140, SHAPE);

    await choose(instance, page, /Propiedad 1$/, 'Variante 2');
    await expectPixel(page, 380, 140, WHITE);
    await expect(instance.getByRole('button', { name: /Propiedad 1$/ })).toContainText(
      'Variante 2',
    );

    await choose(instance, page, /Propiedad 1$/, 'Marco 1');
    await expectPixel(page, 380, 140, SHAPE);
  });

  test('combinar dos componentes como variantes', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'f', 100, 100);
    await createWith(page, 'f', 400, 100);
    await expect(layer(page, 'Marco 2')).toBeVisible();
    for (const name of ['Marco 1', 'Marco 2']) {
      await layer(page, name).click();
      await page.keyboard.press('ControlOrMeta+Alt+KeyK');
      await expect(page.getByRole('region', { name: 'Componente', exact: true })).toBeVisible();
    }
    await layer(page, 'Marco 1').click();
    await layer(page, 'Marco 2').click({ modifiers: ['Shift'] });
    const section = page.getByRole('region', { name: 'Variantes' });
    await section.getByRole('button', { name: 'Combinar como variantes' }).click();

    // Queda elegido el conjunto, con una variante por componente.
    await expect(page.getByRole('region', { name: 'Conjunto de componentes' })).toBeVisible();
    await page.getByRole('button', { name: 'Desplegar Marco 1' }).click();
    await expect(layer(page, 'Propiedad 1=Marco 1')).toBeVisible();
    await expect(layer(page, 'Propiedad 1=Marco 2')).toBeVisible();
  });
});

test.describe('propiedades de componente', () => {
  test('una propiedad booleana vinculada a la visibilidad de una capa', async ({ page }) => {
    await componentWithRectangle(page);

    // Agregar una propiedad booleana al componente.
    const properties = page.getByRole('region', { name: 'Propiedades', exact: true });
    await properties.getByRole('button', { name: 'Agregar una propiedad' }).click();
    await page.getByRole('menuitem', { name: 'Booleana' }).click();
    await expect(
      properties.getByRole('textbox', { name: 'Nombre de la propiedad Propiedad 1' }),
    ).toHaveValue('Propiedad 1');

    // Vincularla a la visibilidad del rectángulo.
    await page.getByRole('button', { name: 'Desplegar Marco 1' }).click();
    await layer(page, 'Rectángulo 1').click();
    const binding = page.getByRole('region', { name: 'Propiedad de componente' });
    await expect(binding).toBeVisible();
    await choose(binding, page, /Visibilidad/, 'Propiedad 1');
    await expect(binding.getByRole('button', { name: /Visibilidad/ })).toContainText('Propiedad 1');

    // Una instancia muestra la propiedad y la usa para mostrar u ocultar el rectángulo.
    await layer(page, 'Marco 1').click();
    await page.getByRole('button', { name: 'Crear una instancia' }).click();
    const instance = page.getByRole('region', { name: 'Instancia' });
    await expect(instance).toBeVisible();
    await expectPixel(page, 380, 140, SHAPE);
    await instance.getByText('Propiedad 1', { exact: true }).click();
    await expectPixel(page, 380, 140, WHITE);
    await instance.getByText('Propiedad 1', { exact: true }).click();
    await expectPixel(page, 380, 140, SHAPE);
  });

  test('renombrar y quitar una propiedad', async ({ page }) => {
    await componentWithRectangle(page);
    const properties = page.getByRole('region', { name: 'Propiedades', exact: true });
    await properties.getByRole('button', { name: 'Agregar una propiedad' }).click();
    await page.getByRole('menuitem', { name: 'Texto' }).click();

    const name = properties.getByRole('textbox', { name: 'Nombre de la propiedad Propiedad 1' });
    await name.fill('Título');
    await name.press('Enter');
    await expect(
      properties.getByRole('textbox', { name: 'Nombre de la propiedad Título' }),
    ).toBeVisible();
    await expect(
      properties.getByRole('textbox', { name: 'Valor por defecto de Título' }),
    ).toHaveValue('Texto');

    await properties.getByRole('button', { name: 'Quitar la propiedad Título' }).click();
    await expect(
      properties.getByRole('textbox', { name: 'Nombre de la propiedad Título' }),
    ).toHaveCount(0);
  });
});
