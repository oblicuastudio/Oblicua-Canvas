import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { canvas, createWith, layer, openEditor } from './helpers';

/**
 * Auditoría de accesibilidad del cierre de la Fase 1 (H10): todo lo que se sumó de H6 a H9
 * (panel de texto, selector de fuentes, edición en el lienzo, exportar, menú Archivo), con
 * axe y recorridos solo con teclado.
 */
async function seriousViolations(page: Page, include?: string): Promise<string[]> {
  let builder = new AxeBuilder({ page }).exclude('canvas');
  if (include) builder = builder.include(include);
  const results = await builder.analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test.describe('accesibilidad de la Fase 1', () => {
  test.beforeEach(async ({ browserName }) => {
    // Firefox (el navegador) se cuelga cuando axe recorre la barra superior (ver ADR 0022).
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe en la barra superior');
  });

  test('panel de texto, selector de fuentes y exportar', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 't', 150, 150);
    await page.keyboard.type('Hola');
    await page.keyboard.press('Escape');
    expect(await seriousViolations(page, '.editor__properties')).toEqual([]);
    // El selector de fuentes abierto.
    await page.getByRole('combobox', { name: 'Fuente' }).click();
    await expect(page.getByRole('option').first()).toBeVisible();
    expect(await seriousViolations(page, '.font-picker__popover')).toEqual([]);
  });

  test('la edición de texto tiene un campo con nombre que recibe el teclado', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 't', 150, 150);
    const field = page.getByRole('textbox', { name: /^Editar el texto/ });
    await expect(field).toBeFocused();
    expect(await seriousViolations(page, '.editor__canvas')).toEqual([]);
  });

  test('menú Archivo y Recientes, también con el teclado', async ({ page }) => {
    await openEditor(page);
    // El menú del archivo (ADR 0062): Archivo es un submenú que se abre con la flecha.
    const menu = page.getByRole('button', { name: /^Menú del archivo/ });
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'Ir al inicio' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'Archivo', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'Documento nuevo' })).toBeFocused();
    expect(await seriousViolations(page, '.file-menu__popover')).toEqual([]);
    // Recientes (después de Abrir y de la demostración) se abre con la flecha a la derecha.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'Recientes' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menu', { name: /recientes/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
  });

  test('exportar solo con el teclado', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 150, 150);
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    const add = page.getByRole('button', { name: 'Agregar una exportación' });
    await add.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /Escala/ })).toBeVisible();
    const exportButton = page.getByRole('button', { name: 'Exportar Rectángulo 1' });
    await exportButton.focus();
    const downloading = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    expect((await downloading).suggestedFilename()).toBe('Rectángulo 1.png');
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
  });
});
