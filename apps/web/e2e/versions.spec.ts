import { expect, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** Historial de versiones (ADR 0059): guardar un punto, verlo y restaurarlo. */
test.describe('historial de versiones', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('guardar con Ctrl/⌘+Alt+S, cambiar y restaurar', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+Alt+s');
    await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Con un rectángulo');
    await page.getByRole('textbox', { name: 'Descripción (opcional)' }).fill('Primera idea');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    await createWith(page, 'o', 260, 160);
    await expect(layer(page, 'Elipse 1')).toBeVisible();

    await page.getByRole('button', { name: 'Archivo' }).click();
    await page.getByRole('menuitem', { name: 'Ver el historial de versiones' }).click();
    const historial = page.getByRole('dialog', { name: 'Historial de versiones' });
    await expect(historial.getByText('Versión actual')).toBeVisible();
    await historial.getByRole('button', { name: /^Con un rectángulo/ }).click();
    await expect(historial.getByText('Primera idea')).toBeVisible();
    await expect(historial.getByRole('img', { name: 'Vista previa de la página' })).toBeVisible();

    await historial.getByRole('button', { name: 'Restaurar esta versión' }).click();
    await historial.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(historial).toBeHidden();
    await expect(layer(page, 'Elipse 1')).toHaveCount(0);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    // Lo de antes de restaurar quedó en el historial: se puede volver.
    await page.getByRole('button', { name: 'Archivo' }).click();
    await page.getByRole('menuitem', { name: 'Ver el historial de versiones' }).click();
    await expect(historial.getByText(/Antes de restaurar «Con un rectángulo»/)).toBeVisible();
  });
});
