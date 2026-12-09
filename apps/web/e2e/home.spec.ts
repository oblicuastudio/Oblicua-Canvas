import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('inicio', () => {
  test('arranca en el Inicio, con crear, recientes y comunidad', async ({ page, browserName }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Inicio — Oblicua Canvas');
    await expect(
      page.getByRole('heading', { name: '¿Qué vamos a diseñar hoy?', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recientes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Comunidad' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Usar la plantilla/ })).toHaveCount(5);
    if (browserName === 'chromium') {
      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(serious.map((v) => v.id)).toEqual([]);
    }
  });

  test('un diseño con tamaño abre el editor con ese marco, y el logo vuelve al Inicio', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Celular/ }).click();
    await expect(page.getByRole('row', { name: 'iPhone 17 Pro' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    const recientes = page.getByRole('list', { name: 'Archivos recientes' });
    await expect(recientes.getByRole('button', { name: 'Abrir Sin título' }).first()).toBeVisible();
    // La miniatura se guarda al volver.
    await expect(recientes.locator('img').first()).toBeVisible();
  });

  test('escribir una idea abre un documento con su nombre y el tamaño que corresponde', async ({
    page,
  }) => {
    await page.goto('/');
    const idea = page.getByRole('textbox', { name: 'Describe lo que quieres diseñar' });
    await idea.fill('una presentación para inversores');
    await expect(
      page.getByText('Se abre con un marco Diapositiva 16:9 · 1920 × 1080'),
    ).toBeVisible();
    await idea.press('Enter');
    await expect(page).toHaveTitle('Una presentación para inversores — Oblicua Canvas');
    await expect(page.getByRole('row', { name: 'Diapositiva 16:9' })).toBeVisible();
  });

  test('una plantilla de la comunidad abre una copia editable', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Usar la plantilla Presentación' }).click();
    await expect(page).toHaveTitle('Presentación — Oblicua Canvas');
    await expect(page.getByRole('row', { name: 'Portada' })).toBeVisible();
    await expect(page.getByRole('row', { name: 'Agenda' })).toBeVisible();
  });

  test('buscar filtra los recientes y eliminar pide confirmación', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Usar la plantilla Redes sociales' }).click();
    await expect(page.getByRole('row', { name: 'Historia' })).toBeVisible();
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    const recientes = page.getByRole('list', { name: 'Archivos recientes' });
    await expect(recientes.getByRole('button', { name: 'Abrir Redes sociales' })).toBeVisible();

    await page.getByRole('searchbox', { name: 'Buscar archivos' }).fill('zzz');
    await expect(page.getByText('No hay archivos con ese nombre.')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Buscar archivos' }).fill('redes');
    await expect(recientes.getByRole('listitem')).toHaveCount(1);

    await page.getByRole('button', { name: 'Más opciones para Redes sociales' }).click();
    await page.getByRole('menuitem', { name: 'Eliminar…' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('no se puede recuperar');
    await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await expect(page.getByText('No hay archivos con ese nombre.')).toBeVisible();
  });
});
