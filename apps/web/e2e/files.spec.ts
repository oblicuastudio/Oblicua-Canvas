import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor, openMenu } from './helpers';

const EJEMPLO = fileURLToPath(
  new URL('../../../packages/format/fixtures/ejemplo.ocanvas.json', import.meta.url),
);

/** Sin File System Access: abrir usa un <input type="file"> y guardar descarga. */
async function withoutFileSystemAccess(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.showOpenFilePicker;
    delete w.showSaveFilePicker;
  });
}

const menu = (page: Page) => ({ click: () => openMenu(page, 'Archivo') });

/** Archivos (H9): guardar, abrir, recientes, exportar. */
test.describe('archivos', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('guardar descarga un .ocanvas que se vuelve a abrir igual', async ({ page }) => {
    await withoutFileSystemAccess(page);
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    const downloading = page.waitForEvent('download');
    await page.keyboard.press('ControlOrMeta+s');
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/\.ocanvas$/);
    const path = await download.path();
    const bytes = readFileSync(path);
    // Un ZIP que empieza con su tipo, sin comprimir.
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    expect(bytes.subarray(38, 72).toString()).toBe('application/vnd.oblicua.canvas+zip');

    // Documento nuevo (vacío) y después abrir el archivo guardado.
    await menu(page).click();
    await page.getByRole('menuitem', { name: 'Documento nuevo' }).click();
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(0);
    // Mientras el menú termina de cerrarse, el teclado es suyo.
    await expect(page.getByRole('menu')).toHaveCount(0);
    const choosing = page.waitForEvent('filechooser');
    await page.keyboard.press('ControlOrMeta+o');
    await (await choosing).setFiles(path);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
  });

  test('abrir un .ocanvas.json y volver al documento anterior desde Recientes', async ({
    page,
  }) => {
    await withoutFileSystemAccess(page);
    await openEditor(page);
    await createWith(page, 'o', 150, 150);
    await expect(layer(page, 'Elipse 1')).toBeVisible();

    const choosing = page.waitForEvent('filechooser');
    await menu(page).click();
    await page.getByRole('menuitem', { name: 'Abrir…' }).click();
    await (await choosing).setFiles(EJEMPLO);
    await expect(layer(page, 'Tarjeta')).toBeVisible();
    await expect(page.getByText(/Se abrió/)).toBeVisible();

    await menu(page).click();
    await page.getByRole('menuitem', { name: 'Recientes' }).click();
    const recent = page.getByRole('menu', { name: /recientes/i });
    await expect(recent.getByRole('menuitem')).toHaveCount(2);
    await recent.getByRole('menuitem').filter({ hasNotText: 'abierto' }).click();
    await expect(layer(page, 'Elipse 1')).toBeVisible();
  });

  test('con File System Access, Guardar escribe sobre el mismo archivo', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'File System Access existe solo en Chromium');
    await page.addInitScript(() => {
      const state = { picks: 0, writes: [] as number[] };
      (window as unknown as { __guardado: typeof state }).__guardado = state;
      (window as unknown as Record<string, unknown>).showSaveFilePicker = async () => {
        state.picks++;
        return {
          name: 'prueba.ocanvas',
          queryPermission: async () => 'granted',
          createWritable: async () => ({
            write: async (data: Uint8Array) => state.writes.push(data.byteLength),
            close: async () => {},
          }),
        };
      };
    });
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.getByText('Guardado en «prueba.ocanvas»')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+s');
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { __guardado: { writes: number[] } }).__guardado.writes.length,
        ),
      )
      .toBe(2);
    // El archivo se eligió una sola vez; la segunda vez se guardó sobre él.
    expect(
      await page.evaluate(
        () => (window as unknown as { __guardado: { picks: number } }).__guardado.picks,
      ),
    ).toBe(1);
  });

  test('exportar una capa en PNG y en SVG', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    const panel = page.getByRole('complementary');
    // Sin configuración: un PNG a 1×.
    let downloading = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Exportar Rectángulo 1' }).click();
    let download = await downloading;
    expect(download.suggestedFilename()).toBe('Rectángulo 1.png');
    const png = readFileSync(await download.path());
    expect(png.subarray(1, 4).toString()).toBe('PNG');

    // Una configuración en SVG.
    await panel.getByRole('button', { name: 'Agregar una exportación' }).click();
    await panel
      .getByRole('radiogroup', { name: 'Formato' })
      .last()
      .getByRole('radio', { name: 'SVG' })
      .click();
    downloading = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Exportar Rectángulo 1' }).click();
    download = await downloading;
    expect(download.suggestedFilename()).toBe('Rectángulo 1.svg');
    const svg = readFileSync(await download.path(), 'utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain('<rect width="100" height="100"');
  });

  test('la demostración se abre desde el menú Archivo', async ({ page }) => {
    await openEditor(page);
    await menu(page).click();
    await page.getByRole('menuitem', { name: 'Abrir la demostración' }).click();
    await expect(layer(page, 'Portada')).toBeVisible();
    await expect(page.getByRole('option', { name: 'Tarjetas' })).toBeVisible();
  });

  test('soltar un archivo sobre el editor lo abre', async ({ page }) => {
    await openEditor(page);
    const json = readFileSync(EJEMPLO, 'utf8');
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.items.add(new File([text], 'ejemplo.ocanvas.json', { type: 'application/json' }));
      const target = document.querySelector('.editor') as Element;
      target.dispatchEvent(
        new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }),
      );
      target.dispatchEvent(
        new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
      );
    }, json);
    await expect(layer(page, 'Tarjeta')).toBeVisible();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
  });
});
