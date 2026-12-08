import { type Browser, expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/**
 * Colaboración con el servidor de sync (H19): Playwright levanta el servidor de Node junto con
 * el editor (ver `playwright.config.ts`). Cada persona es un contexto aparte del navegador, con
 * su propio IndexedDB, como si fueran dos equipos.
 */

const remoteStatus = (page: Page) => page.locator('.statusbar__remote');

/** Comparte el documento abierto y devuelve un enlace con ese permiso. */
async function shareLink(page: Page, permission: 'Puede ver' | 'Puede editar'): Promise<string> {
  await page.getByRole('button', { name: 'Compartir', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Compartir' });
  const share = dialog.getByRole('button', { name: 'Compartir con un enlace' });
  if (await share.isVisible()) await share.click();
  await expect(dialog.getByText('Conectado')).toBeVisible();
  await dialog.getByRole('button', { name: /Quien tenga el enlace/ }).click();
  await page.getByRole('option', { name: permission }).click();
  await dialog.getByRole('button', { name: 'Copiar enlace' }).click();
  const input = dialog.getByRole('textbox', { name: 'Enlace', exact: true });
  await expect(input).toHaveValue(/#sala=.+&token=v1\./);
  const link = await input.inputValue();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  return link;
}

/** Abre el enlace en otro "equipo" (un contexto nuevo del navegador). */
async function openAsGuest(browser: Browser, link: string): Promise<Page> {
  const context = await browser.newContext({ locale: 'es-AR' });
  const guest = await context.newPage();
  await guest.goto(link);
  await expect(remoteStatus(guest)).toHaveAttribute('data-status', 'connected');
  await expect(canvas(guest)).toHaveAttribute('data-ready', '');
  return guest;
}

test.describe('colaboración', () => {
  test('compartir, abrir el enlace en otro equipo y editar los dos a la vez', async ({
    page,
    browser,
  }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    const link = await shareLink(page, 'Puede editar');
    await expect(remoteStatus(page)).toHaveText('Conectado');

    const guest = await openAsGuest(browser, link);
    const guestErrors = collectErrors(guest);
    // El documento llegó entero, y el token salió de la barra de direcciones.
    await expect(layer(guest, 'Rectángulo 1')).toBeVisible();
    expect(new URL(guest.url()).hash).toBe('');
    await expect(guest.getByTestId('solo-lectura')).toHaveCount(0);

    // Lo de cada uno le llega al otro.
    await createWith(page, 'o', 320, 140);
    await expect(layer(guest, 'Elipse 1')).toBeVisible();
    await createWith(guest, 'r', 200, 320);
    await expect(layer(page, 'Rectángulo 2')).toBeVisible();

    // Deshacer solo deshace lo propio.
    await canvas(guest).click({ position: { x: 600, y: 500 } });
    await guest.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Rectángulo 2')).toHaveCount(0);
    await expect(layer(guest, 'Elipse 1')).toBeVisible();

    // Al recargar, se abre la copia del dispositivo y se vuelve a conectar.
    await guest.reload();
    await expect(remoteStatus(guest)).toHaveAttribute('data-status', 'connected');
    await expect(layer(guest, 'Elipse 1')).toBeVisible();

    errors.check();
    guestErrors.check();
    await guest.context().close();
  });

  test('con un enlace para ver no se puede editar', async ({ page, browser }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    const link = await shareLink(page, 'Puede ver');

    const viewer = await openAsGuest(browser, link);
    await expect(viewer.getByTestId('solo-lectura')).toBeVisible();
    await expect(viewer.getByRole('radio', { name: 'Mover' })).toBeVisible();
    await expect(viewer.getByRole('radio', { name: 'Rectángulo' })).toHaveCount(0);

    // Ni las herramientas ni los atajos cambian el documento.
    await canvas(viewer).click({ position: { x: 5, y: 5 } });
    await viewer.keyboard.press('o');
    await canvas(viewer).click({ position: { x: 400, y: 300 } });
    await viewer.keyboard.press('ControlOrMeta+a');
    await viewer.keyboard.press('Delete');
    await expect(layer(viewer, 'Rectángulo 1')).toBeVisible();
    await expect(layer(viewer, 'Elipse 1')).toHaveCount(0);

    // Pero ve lo que hacen los demás.
    await createWith(page, 'o', 320, 140);
    await expect(layer(viewer, 'Elipse 1')).toBeVisible();
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    await viewer.context().close();
  });

  test('un enlace que no sirve lo explica y deja volver a los documentos propios', async ({
    page,
  }) => {
    await page.goto('/#sala=no-existe&token=v1.e30.firma-falsa');
    await expect(page.getByText('No se pudo abrir el enlace')).toBeVisible();
    await page.getByRole('button', { name: 'Abrir mis documentos' }).click();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    expect(new URL(page.url()).hash).toBe('');
  });
});
