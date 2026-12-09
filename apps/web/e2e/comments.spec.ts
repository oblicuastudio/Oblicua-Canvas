import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, dragOnCanvas, layer, openEditor } from './helpers';

/** Comentarios (H21): la herramienta Comentar, los marcadores, los hilos y el panel. */

const pins = (page: Page) => page.locator('.comment-pin');
const panel = (page: Page) => page.getByRole('complementary', { name: 'Comentarios' });

async function comment(page: Page, x: number, y: number, text: string): Promise<void> {
  // Con un hilo abierto, el primer clic solo lo cierra (como en Figma).
  const open = page.getByRole('region', { name: 'Hilo de comentarios' });
  if (await open.isVisible()) await page.keyboard.press('Escape');
  await expect(open).toHaveCount(0);
  await canvas(page).click({ position: { x, y } });
  const field = page.getByRole('textbox', { name: 'Agregar un comentario' });
  await expect(field).toBeFocused();
  await field.fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Hilo de comentarios' })).toContainText(text);
}

test.describe('comentarios', () => {
  test('comentar, responder, resolver y verlos en el panel', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await expect(page.getByRole('radio', { name: 'Comentar' })).toBeChecked();
    await expect(panel(page)).toContainText('No hay comentarios');

    await comment(page, 150, 150, '¿Lo hacemos más grande?');
    await expect(pins(page)).toHaveCount(1);
    await expect(panel(page)).toContainText('¿Lo hacemos más grande?');

    const thread = page.getByRole('region', { name: 'Hilo de comentarios' });
    await thread.getByRole('textbox', { name: 'Responder' }).fill('Dale');
    await thread.getByRole('button', { name: 'Responder' }).click();
    await expect(thread).toContainText('Dale');
    await expect(panel(page)).toContainText('1 respuesta');

    // Resolver lo esconde, salvo con "Mostrar resueltos".
    await thread.getByRole('button', { name: 'Resolver' }).click();
    await page.keyboard.press('Escape');
    await expect(pins(page)).toHaveCount(0);
    await expect(panel(page)).toContainText('No hay comentarios');
    await panel(page).getByText('Mostrar resueltos').click();
    await expect(pins(page)).toHaveCount(1);
    await expect(panel(page)).toContainText('Resuelto');

    // Esc sin nada abierto sale de la herramienta.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('radio', { name: 'Mover' })).toBeChecked();
    await expect(pins(page)).toHaveCount(0);
    errors.check();
  });

  test('un comentario sobre una capa se mueve con ella', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await comment(page, 160, 160, 'Anclado');
    await page.keyboard.press('Escape');
    const before = await pins(page).boundingBox();

    await page.keyboard.press('Escape');
    await dragOnCanvas(page, [170, 170], [270, 220]);
    await page.keyboard.press('c');
    await expect(pins(page)).toHaveCount(1);
    const after = await pins(page).boundingBox();
    if (!before || !after) throw new Error('No se ve el marcador');
    expect(after.x - before.x).toBeCloseTo(100, 0);
    expect(after.y - before.y).toBeCloseTo(50, 0);
  });

  test('ir a un comentario desde el panel, borrarlo y que quede al recargar', async ({ page }) => {
    await openEditor(page);
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await comment(page, 200, 200, 'Queda guardado');
    await comment(page, 400, 300, 'Este se borra');

    await expect(page.locator('.statusbar__save')).toHaveText('Guardado en este dispositivo');
    await page.reload();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    await canvas(page).click({ position: { x: 600, y: 500 } });
    await page.keyboard.press('c');
    await expect(pins(page)).toHaveCount(2);

    await panel(page)
      .getByRole('button', { name: /Este se borra/ })
      .click();
    const thread = page.getByRole('region', { name: 'Hilo de comentarios' });
    await expect(thread).toContainText('Este se borra');
    await thread.getByRole('button', { name: 'Eliminar el hilo' }).click();
    await expect(pins(page)).toHaveCount(1);
    await expect(panel(page)).not.toContainText('Este se borra');
  });

  test('viajan dentro del .ocanvas al guardar y abrir', async ({ page }) => {
    // Sin File System Access: Guardar descarga el archivo.
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      delete w.showOpenFilePicker;
      delete w.showSaveFilePicker;
    });
    await openEditor(page);
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await comment(page, 200, 200, 'Viaja en el archivo');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    const downloading = page.waitForEvent('download');
    await page.keyboard.press('ControlOrMeta+s');
    const path = await (await downloading).path();

    await page.getByRole('button', { name: 'Archivo' }).click();
    await page.getByRole('menuitem', { name: 'Documento nuevo' }).click();
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await expect(panel(page)).toContainText('No hay comentarios');
    const choosing = page.waitForEvent('filechooser');
    await page.keyboard.press('ControlOrMeta+o');
    await (await choosing).setFiles(path);
    await expect(panel(page)).toContainText('Viaja en el archivo');
  });

  test('los comentarios no tienen fallas de accesibilidad graves', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe en la barra superior');
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await comment(page, 150, 150, 'Hola');
    const results = await new AxeBuilder({ page })
      .exclude('canvas')
      .include('.comments')
      .include('.editor__properties')
      .analyze();
    const serious = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    expect(serious).toEqual([]);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
  });
});
