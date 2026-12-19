import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, layer } from './helpers';

/**
 * Recorridos como los de una persona: entrando por el Inicio, con el motor ya cargado y mirando
 * qué queda en pantalla (ADR 0083).
 */
async function openHome(page: Page) {
  await page.goto('/');
  const templates = page.getByRole('list', { name: 'Plantillas destacadas' });
  await templates.scrollIntoViewIfNeeded();
  await expect(templates.locator('img').first()).toBeVisible({ timeout: 20_000 });
}

const zoomOf = async (page: Page) => {
  const label = await page.getByRole('button', { name: /^Zoom: / }).getAttribute('aria-label');
  return Number.parseInt(label?.replace(/\D/g, '') ?? '', 10);
};

const ready = (page: Page) => expect(canvas(page)).toHaveAttribute('data-ready', '');
const goHome = (page: Page) =>
  page.getByRole('button', { name: 'Oblicua Canvas', exact: true }).click();

async function signUp(page: Page) {
  const response = await page.request.post('http://localhost:8787/api/cuenta/registro', {
    data: {
      email: `prueba-${crypto.randomUUID()}@oblicua.test`,
      password: 'una-clave-larga',
      name: 'Ana',
    },
  });
  const { token, expiresAt, cuenta } = await response.json();
  await page.addInitScript(
    (session) => localStorage.setItem('oblicua-canvas.cuenta', JSON.stringify(session)),
    { token, expiresAt, profile: cuenta },
  );
}

test.describe('recorridos', () => {
  for (const account of [false, true]) {
    test(`crear, dibujar, volver y reabrir ${account ? 'con cuenta' : 'sin cuenta'}`, async ({
      page,
    }) => {
      const errors = collectErrors(page);
      if (account) await signUp(page);
      await openHome(page);
      await page.getByRole('button', { name: 'Sitio web', exact: true }).click();
      await ready(page);
      await expect.poll(() => zoomOf(page)).toBeGreaterThan(20);

      const box = await canvas(page).boundingBox();
      if (!box) throw new Error('sin lienzo');
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.keyboard.press('r');
      await page.mouse.move(x - 60, y - 40);
      await page.mouse.down();
      await page.mouse.move(x + 60, y + 40, { steps: 5 });
      await page.mouse.up();
      // Dibujado dentro del marco, y con una medida que se puede trabajar.
      const width = page.getByRole('textbox', { name: 'Ancho' });
      const size = Number.parseFloat((await width.inputValue()).replace(/\./g, ''));
      expect(size).toBeGreaterThan(100);
      expect(size).toBeLessThan(600);

      await goHome(page);
      const recents = page.getByRole('list', { name: 'Archivos recientes' });
      const card = recents.getByRole('button', { name: 'Abrir Sin título' }).first();
      await card.click();
      await ready(page);
      await expect.poll(() => zoomOf(page)).toBeGreaterThan(20);
      await expect(layer(page, 'Escritorio')).toBeVisible();

      // Crear otro desde ahí no mezcla los archivos.
      await goHome(page);
      await page.getByRole('button', { name: 'App móvil', exact: true }).click();
      await ready(page);
      await expect(layer(page, 'iPhone 17 Pro')).toBeVisible();
      await expect(layer(page, 'Escritorio')).toHaveCount(0);
      await expect.poll(() => zoomOf(page)).toBeGreaterThan(20);

      // Y después de recargar sigue ahí.
      await page.reload();
      await ready(page);
      await expect(layer(page, 'iPhone 17 Pro')).toBeVisible();
      await expect.poll(() => zoomOf(page)).toBeGreaterThan(20);
      errors.check();
    });
  }

  test('cada plantilla abre con su contenido a la vista', async ({ page }) => {
    test.setTimeout(90_000);
    const errors = collectErrors(page);
    await openHome(page);
    await page.getByRole('button', { name: 'Explorar comunidad' }).click();
    const list = page.getByRole('list', { name: 'Plantillas de la comunidad' });
    const count = await list.getByRole('listitem').count();
    expect(count).toBe(12);
    for (let i = 0; i < count; i++) {
      await list.getByRole('listitem').nth(i).getByRole('button').click();
      await ready(page);
      await expect
        .poll(() => zoomOf(page), { message: `zoom de la plantilla ${i}` })
        .toBeGreaterThan(8);
      await goHome(page);
      await page
        .getByRole('navigation', { name: 'Secciones' })
        .getByRole('button', { name: 'Comunidad' })
        .click();
    }
    errors.check();
  });

  test('la Pizarra desde el Inicio se puede usar enseguida', async ({ page }) => {
    const errors = collectErrors(page);
    await openHome(page);
    await page.getByRole('button', { name: 'Pizarra', exact: true }).click();
    await ready(page);
    await expect(page.getByRole('radio', { name: 'Pizarra' })).toBeChecked();
    await expect.poll(() => zoomOf(page)).toBe(100);
    // Una sola pizarra, y el espacio de diseño sigue aparte.
    await page.getByRole('radio', { name: 'Diseño' }).click();
    await expect(page.getByRole('radio', { name: 'Diseño' })).toBeChecked();
    errors.check();
  });

  test('a medida: pide el tamaño y abre ese marco', async ({ page }) => {
    const errors = collectErrors(page);
    await openHome(page);
    await page.getByRole('button', { name: 'A medida', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Tamaño a medida' });
    await dialog.getByLabel('Ancho (px)').fill('3000');
    await dialog.getByLabel('Alto (px)').fill('1200');
    await dialog.getByRole('button', { name: 'Crear' }).click();
    await ready(page);
    await expect(layer(page, 'Marco')).toBeVisible();
    await expect.poll(() => zoomOf(page)).toBeGreaterThan(10);
    errors.check();
  });
});
