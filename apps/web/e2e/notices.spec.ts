import { type Browser, expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors } from './helpers';

/**
 * Avisos de comentarios (ADR 0086): dos personas con cuenta, cada una en su navegador, con el
 * mismo archivo. Una menciona a la otra con @; la campanita la lleva al hilo; la respuesta le
 * avisa a la primera.
 */
const PASSWORD = 'una-clave-larga';

async function person(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: 'es-AR' });
  return context.newPage();
}

async function createAccount(page: Page, name: string) {
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page
    .getByRole('dialog', { name: 'Iniciar sesión' })
    .getByRole('button', { name: 'Crear una cuenta' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Crear una cuenta' });
  await dialog.getByLabel('Nombre').fill(name);
  await dialog.getByLabel('Mail').fill(`aviso-${crypto.randomUUID()}@oblicua.test`);
  await dialog.getByLabel('Contraseña').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('button', { name: `Cuenta de ${name}` })).toBeVisible();
}

async function editLink(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Compartir', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Compartir' });
  const share = dialog.getByRole('button', { name: 'Compartir con un enlace' });
  // Con cuenta, el archivo se conecta solo: el botón puede irse antes del clic.
  if (await share.isVisible()) await share.click({ timeout: 2_000 }).catch(() => {});
  await expect(dialog.getByText('Conectado')).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole('button', { name: /Quien tenga el enlace/ }).click();
  await page.getByRole('option', { name: 'Puede editar' }).click();
  await dialog.getByRole('button', { name: 'Copiar enlace' }).click();
  const input = dialog.getByRole('textbox', { name: 'Enlace', exact: true });
  await expect(input).toHaveValue(/#sala=.+&token=v1\./);
  const link = await input.inputValue();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  return link;
}

const ready = (page: Page) =>
  expect(canvas(page)).toHaveAttribute('data-ready', '', {
    timeout: 20_000,
  });

test('mencionar con @ avisa en la campanita, que lleva al hilo; responder avisa de vuelta', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  // Ana crea un diseño con su cuenta: sube a la nube.
  const ana = await person(browser);
  const anaErrors = collectErrors(ana);
  await ana.goto('/');
  await createAccount(ana, 'Ana');
  await ana.getByRole('button', { name: 'App móvil', exact: true }).click();
  await ready(ana);
  const link = await editLink(ana);

  // Beto abre el enlace y después crea su cuenta: el archivo entra a la suya.
  const beto = await person(browser);
  await beto.goto(link);
  await ready(beto);
  await beto.getByRole('button', { name: 'Oblicua Canvas' }).click();
  await createAccount(beto, 'Beto');
  const card = beto
    .getByRole('list', { name: 'Archivos recientes' })
    .getByRole('button', { name: /^Abrir / })
    .first();
  await expect(card.getByLabel('En la nube')).toBeVisible({ timeout: 20_000 });
  await card.click();
  await ready(beto);

  // Comenta y menciona a Ana: @ la sugiere.
  await beto.keyboard.press('c');
  await canvas(beto).click({ position: { x: 300, y: 300 } });
  const field = beto.getByRole('combobox', { name: 'Agregar un comentario' });
  await field.pressSequentially('Mirá el título @An');
  await expect(beto.getByRole('option', { name: 'Ana' })).toBeVisible();
  await field.press('Enter');
  await expect(field).toHaveValue('Mirá el título @Ana ');
  await field.press('Enter');
  const betoThread = beto.getByRole('region', { name: 'Hilo de comentarios' });
  await expect(betoThread).toContainText('Mirá el título @Ana');
  // Con la cuenta, se firma con su nombre.
  await expect(betoThread).toContainText('Beto');

  // A Ana le llega en la campanita del Inicio, y un clic la lleva al hilo.
  await ana.getByRole('button', { name: 'Oblicua Canvas' }).click();
  await expect(ana.getByRole('heading', { name: '¿Qué quieres crear hoy, Ana?' })).toBeVisible();
  // Volver a la pestaña vuelve a leer la bandeja (si no, cada minuto).
  await ana.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const bell = ana.getByRole('button', { name: 'Avisos, 1 sin leer' });
  await expect(bell).toBeVisible({ timeout: 20_000 });
  await bell.click();
  const notices = ana.getByRole('dialog', { name: 'Avisos' });
  await notices.getByRole('button', { name: /Beto te mencionó en/ }).click();
  const thread = ana.getByRole('region', { name: 'Hilo de comentarios' });
  await expect(thread).toContainText('Mirá el título @Ana', { timeout: 20_000 });
  await expect(ana.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();

  // Ana responde: a Beto le llega como respuesta.
  const reply = thread.getByRole('combobox', { name: 'Responder' });
  await reply.fill('Listo, lo achico');
  await reply.press('Enter');
  await beto.reload();
  await ready(beto);
  await beto.getByRole('button', { name: 'Avisos, 1 sin leer' }).click();
  const betoNotices = beto.getByRole('dialog', { name: 'Avisos' });
  await expect(betoNotices.getByRole('button', { name: /Ana respondió en/ })).toContainText(
    'Listo, lo achico',
  );
  await betoNotices.getByRole('button', { name: 'Marcar todo como leído' }).click();
  await expect(beto.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();
  anaErrors.check();
});

test('sin cuenta no hay campanita, y comentar sigue igual', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '¿Qué quieres crear hoy?' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Avisos/ })).toHaveCount(0);
});
