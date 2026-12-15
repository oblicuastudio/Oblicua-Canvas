import { expect, test } from '@playwright/test';
import { collectErrors, layer, openEditor } from './helpers';

/** Panel de Recursos (ADR 0076): formas, íconos y textos con un clic, y las variables. */
test.describe('recursos', () => {
  test('insertar una forma, un ícono y un texto desde Recursos', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    const left = page.getByRole('complementary', { name: 'Capas' });
    await left.getByRole('tab', { name: 'Recursos' }).click();

    await left.getByRole('button', { name: 'Insertar Estrella' }).click();
    await left.getByRole('searchbox', { name: 'Buscar elementos' }).fill('casa');
    await expect(left.getByRole('button', { name: /^Insertar el ícono/ })).toHaveCount(1);
    await left.getByRole('button', { name: 'Insertar el ícono House' }).click();

    await left.getByRole('tab', { name: 'Texto' }).click();
    await left
      .getByRole('tabpanel', { name: 'Texto' })
      .getByRole('button', { name: 'Título', exact: true })
      .click();

    await left.getByRole('tab', { name: 'Marca' }).click();
    await expect(left.getByText(/Los colores de la marca son los estilos de color/)).toBeVisible();

    await left.getByRole('tab', { name: 'Capas' }).click();
    await expect(layer(page, 'Estrella 1')).toBeVisible();
    await expect(layer(page, 'House')).toBeVisible();
    await expect(layer(page, 'Título')).toBeVisible();

    // La pestaña Variables del panel derecho invita a crear las primeras.
    const right = page.getByRole('complementary', { name: 'Propiedades' });
    await right.getByRole('tab', { name: 'Variables' }).click();
    await expect(right.getByText('Todavía no hay variables')).toBeVisible();
    errors.check();
  });
});
