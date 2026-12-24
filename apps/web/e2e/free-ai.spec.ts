import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, layer, openEditor } from './helpers';

/** IA gratis (ADR 0082), con el servidor simulado: no se llama a ningún modelo. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Una cuenta nueva en el servidor de las pruebas. */
async function signedIn(page: Page): Promise<void> {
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

async function fakeAi(page: Page, options: { images?: number } = {}) {
  const asked: unknown[] = [];
  let texts = 20;
  let images = options.images ?? 3;
  const quota = () => ({
    cupo: {
      texto: { tope: 20, quedan: texts },
      imagen: { tope: 3, quedan: images, ...(images === 0 ? { agotado: 'persona' } : {}) },
    },
    renueva: Date.now() + 3_600_000,
  });
  await page.route('**/api/ia', (route) => route.fulfill({ json: quota() }));
  await page.route('**/api/ia/textos', (route) => {
    const body = route.request().postDataJSON() as { accion: string; textos: string[] };
    asked.push(body);
    texts--;
    const fixed = body.accion.startsWith('nombrar')
      ? body.textos.map((_, index) => `Tarjeta ${'abc'[index]}`)
      : body.textos.map((text) => text.replace('sesion', 'sesión'));
    return route.fulfill({ json: { textos: fixed, ...quota() } });
  });
  await page.route('**/api/ia/imagen', (route) => {
    asked.push(route.request().postDataJSON());
    images--;
    return route.fulfill({ body: PNG, contentType: 'image/png' });
  });
  return asked;
}

async function writeText(page: Page, x: number, y: number, text: string) {
  await page.keyboard.press('t');
  await canvas(page).click({ position: { x, y } });
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
}

test.describe('IA gratis', () => {
  test('sin cuenta explica qué es y ofrece entrar', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'Usar OBLICUA AI' }).click();
    const panel = page.getByRole('region', { name: 'OBLICUA AI' });
    await panel.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByRole('dialog', { name: 'Iniciar sesión' })).toBeVisible();
  });

  test('corregir los textos de la página, revisar y aplicar en un paso', async ({ page }) => {
    const errors = collectErrors(page);
    await signedIn(page);
    const asked = await fakeAi(page);
    await page.goto('/?editor');
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    await writeText(page, 420, 200, 'Iniciar sesion');
    await writeText(page, 420, 300, 'Comprar');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Usar OBLICUA AI' }).click();
    const panel = page.getByRole('region', { name: 'OBLICUA AI' });
    await expect(panel).toContainText('Gratis: quedan 20 de 20 hoy');
    await panel.getByRole('button', { name: 'Corregir' }).click();

    const changes = panel.getByRole('list', { name: 'Cambios propuestos' });
    await expect(changes.getByRole('listitem')).toHaveCount(1);
    await expect(changes).toContainText('Iniciar sesión');
    expect(asked).toHaveLength(1);
    await panel.getByRole('button', { name: 'Aplicar 1 cambio' }).click();
    await expect(panel).toContainText('Gratis: quedan 19 de 20 hoy');
    // Ya está corregido: no queda nada por cambiar.
    await panel.getByRole('button', { name: 'Corregir' }).click();
    await expect(panel).toContainText('No hay nada que corregir.');

    // Se deshace de una vez.
    await canvas(page).focus();
    await page.keyboard.press('Control+z');
    await panel.getByRole('button', { name: 'Corregir' }).click();
    await expect(changes.getByRole('listitem')).toHaveCount(1);
    errors.check();
  });

  test('nombrar las capas que nadie nombró, y deshacer', async ({ page }) => {
    const errors = collectErrors(page);
    await signedIn(page);
    const asked = await fakeAi(page);
    await page.goto('/?editor');
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    await page.keyboard.press('r');
    await canvas(page).click({ position: { x: 420, y: 200 } });
    await page.keyboard.press('Escape');
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    await page.getByRole('button', { name: 'Usar OBLICUA AI' }).click();
    const panel = page.getByRole('region', { name: 'OBLICUA AI' });
    await panel.getByRole('button', { name: 'Nombrar 1 capa' }).click();
    const changes = panel.getByRole('list', { name: 'Cambios propuestos' });
    await expect(changes).toContainText('Rectángulo 1');
    expect(asked).toEqual([{ accion: 'nombrar-es', textos: ['rectangle; 100x100; top level'] }]);
    await panel.getByRole('button', { name: 'Aplicar 1 cambio' }).click();
    await expect(layer(page, 'Tarjeta a')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Las capas ya tienen nombre' })).toBeDisabled();
    await canvas(page).focus();
    await page.keyboard.press('Control+z');
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    errors.check();
  });

  test('crear una imagen gratis, colocarla y quedarse sin cupo', async ({ page }) => {
    const errors = collectErrors(page);
    await signedIn(page);
    await fakeAi(page, { images: 1 });
    await page.goto('/?editor');
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    await page.getByRole('button', { name: 'Usar OBLICUA AI' }).click();
    const panel = page.getByRole('region', { name: 'OBLICUA AI' });
    await panel.getByRole('tab', { name: 'Imágenes' }).click();
    await panel.getByLabel('Describe la imagen').fill('Una empanada dorada');
    await panel.getByRole('button', { name: 'Generar gratis' }).click();
    await panel.getByRole('button', { name: 'Colocar en el lienzo' }).click();
    await expect(layer(page, 'Una empanada dorada')).toBeVisible();
    await expect(panel).toContainText('Ya usaste tu cupo gratis de hoy.');
    await expect(panel.getByRole('button', { name: 'Generar gratis' })).toBeDisabled();
    errors.check();
  });
});
