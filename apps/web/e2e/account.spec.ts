import { expect, type Page, test } from '@playwright/test';
import { collectErrors } from './helpers';

/**
 * Cuentas de Oblicua Canvas y documentos en la nube (ADR 0055 y 0057), contra el servidor de
 * las pruebas: cada prueba crea su propia cuenta con un mail nuevo.
 */
const newEmail = () => `prueba-${crypto.randomUUID()}@oblicua.test`;
const PASSWORD = 'una-clave-larga';

async function openDialog(page: Page) {
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  return page.getByRole('dialog', { name: 'Iniciar sesión' });
}

async function createAccount(page: Page, email: string) {
  const dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Crear una cuenta' }).click();
  const create = page.getByRole('dialog', { name: 'Crear una cuenta' });
  await create.getByLabel('Nombre').fill('Ana Prueba');
  await create.getByLabel('Mail').fill(email);
  await create.getByLabel('Contraseña').fill(PASSWORD);
  await create.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(create).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cuenta de Ana Prueba' })).toBeVisible();
}

async function signIn(page: Page, email: string) {
  const dialog = await openDialog(page);
  await dialog.getByLabel('Mail').fill(email);
  await dialog.getByLabel('Contraseña').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Entrar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cuenta de Ana Prueba' })).toBeVisible();
}

test('crear la cuenta sube los archivos de este navegador, y se abren desde otro', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const email = newEmail();

  // Primera computadora: un diseño hecho sin cuenta.
  const first = await browser.newContext();
  const page = await first.newPage();
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'App móvil', exact: true }).click();
  await expect(page.getByRole('row', { name: 'iPhone 17 Pro' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
  await page.getByRole('button', { name: 'Oblicua Canvas' }).click();

  await createAccount(page, email);
  await expect(page.getByText('Tus archivos están en la nube')).toBeVisible({ timeout: 20_000 });
  const card = page
    .getByRole('list', { name: 'Archivos recientes' })
    .getByRole('button', { name: /^Abrir / })
    .first();
  await expect(card.getByLabel('En la nube')).toBeVisible();
  // Se queda en Oblicua Canvas.
  await expect(page).toHaveTitle('Inicio — Oblicua Canvas');
  errors.check();

  // Segunda computadora, sin nada guardado: entra con la misma cuenta y el archivo está.
  const second = await browser.newContext();
  const other = await second.newPage();
  await other.goto('/');
  await expect(other.getByText('Todavía no hay archivos', { exact: false })).toBeVisible();
  await signIn(other, email);
  const cloudCard = other
    .getByRole('list', { name: 'Archivos recientes' })
    .getByRole('button', { name: /^Abrir / })
    .first();
  await expect(cloudCard.getByLabel('En la nube')).toBeVisible({ timeout: 20_000 });
  await cloudCard.click();
  await expect(other.getByRole('row', { name: 'iPhone 17 Pro' })).toBeVisible({ timeout: 20_000 });

  // La sesión sigue al recargar, y cerrar sesión la quita.
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Cuenta de Ana Prueba' })).toBeVisible();
  await other.getByRole('button', { name: 'Cuenta de Ana Prueba' }).click();
  await other.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await expect(other.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();

  await first.close();
  await second.close();
});

test('avisa si la contraseña no coincide o el mail ya tiene cuenta', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await createAccount(page, email);
  await page.getByRole('button', { name: 'Cuenta de Ana Prueba' }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();

  const dialog = await openDialog(page);
  await dialog.getByLabel('Mail').fill(email);
  await dialog.getByLabel('Contraseña').fill('otra-clave');
  await dialog.getByRole('button', { name: 'Entrar' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('El mail o la contraseña no coinciden.');

  await dialog.getByRole('button', { name: 'Crear una cuenta' }).click();
  const create = page.getByRole('dialog', { name: 'Crear una cuenta' });
  await create.getByLabel('Mail').fill(email);
  await create.getByLabel('Contraseña').fill(PASSWORD);
  await create.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(create.getByRole('alert')).toHaveText(
    'Ya hay una cuenta con ese mail. Entra con tu contraseña.',
  );
});
