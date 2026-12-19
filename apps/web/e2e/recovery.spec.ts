import { expect, type Page, test } from '@playwright/test';
import { canvas, openEditor } from './helpers';

/** Que Canvas se vea y se recupere (ADR 0083). */
const zoomOf = async (page: Page) => {
  const label = await page.getByRole('button', { name: /^Zoom: / }).getAttribute('aria-label');
  return Number.parseInt(label?.replace(/\D/g, '') ?? '', 10);
};

/** El Inicio con sus miniaturas dibujadas: el motor ya está cargado, como al usarlo. */
async function openHome(page: Page) {
  await page.goto('/');
  const templates = page.getByRole('list', { name: 'Plantillas destacadas' });
  await templates.scrollIntoViewIfNeeded();
  await expect(templates.locator('img').first()).toBeVisible({ timeout: 20_000 });
}

test.describe('abrir y recuperarse', () => {
  for (const name of ['Sitio web', 'App móvil', 'Presentación', 'Redes sociales']) {
    test(`crear ${name} abre con el marco a la vista`, async ({ page }) => {
      await openHome(page);
      await page
        .getByRole('group', { name: 'Crear' })
        .getByRole('button', { name, exact: true })
        .click();
      await expect(canvas(page)).toHaveAttribute('data-ready', '');
      await expect.poll(() => zoomOf(page)).toBeGreaterThan(20);
    });
  }

  test('también en una ventana angosta', async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 600 });
    await openHome(page);
    await page
      .getByRole('group', { name: 'Crear' })
      .getByRole('button', { name: 'Sitio web', exact: true })
      .click();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    await expect.poll(() => zoomOf(page)).toBeGreaterThan(10);
  });

  test('una pestaña de una versión anterior se recarga sola', async ({ page }) => {
    await openEditor(page);
    await page.evaluate(() => {
      (window as { marca?: boolean }).marca = true;
    });
    const failed = () =>
      page.evaluate(() =>
        window.dispatchEvent(new Event('vite:preloadError', { cancelable: true })),
      );
    // Con la misma versión (un corte de red, por ejemplo) no se recarga.
    await Promise.all([page.waitForResponse('/'), failed()]);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as { marca?: boolean }).marca)).toBe(true);

    await page.route(
      (url) => url.pathname === '/' && url.search === '',
      (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<script type="module" crossorigin src="/assets/index-nueva.js"></script>',
        }),
    );
    await Promise.all([page.waitForEvent('load'), failed()]);
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    expect(await page.evaluate(() => (window as { marca?: boolean }).marca)).toBeUndefined();
  });
});
