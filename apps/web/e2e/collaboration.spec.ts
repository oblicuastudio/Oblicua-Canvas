import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor, zoom } from './helpers';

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

/** Cambia el nombre con el que los demás ven a esta persona. */
async function rename(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Tu nombre:/ }).click();
  const field = page.getByRole('textbox', { name: 'Tu nombre' });
  await field.fill(name);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('button', { name: `Tu nombre: ${name}` })).toBeVisible();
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
    await expect(
      viewer
        .getByRole('radiogroup', { name: 'Herramienta activa' })
        .getByRole('radio', { name: 'Rectángulo' }),
    ).toHaveCount(0);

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

    // Y puede inspeccionar y exportar con el modo desarrollador.
    await layer(viewer, 'Rectángulo 1').click();
    await viewer.getByRole('radio', { name: 'Desarrollo' }).click();
    await expect(viewer.getByTestId('css')).toContainText('width: 100px;');
    const downloading = viewer.waitForEvent('download');
    await viewer.getByRole('button', { name: 'SVG', exact: true }).click();
    expect((await downloading).suggestedFilename()).toBe('Rectángulo 1.svg');
    await viewer.context().close();
  });

  test('presencia: quién está, su puntero y su selección', async ({ page, browser }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    const link = await shareLink(page, 'Puede editar');
    const guest = await openAsGuest(browser, link);
    await rename(guest, 'Beto');

    // Su avatar, para seguirla.
    await expect(page.getByRole('button', { name: 'Seguir a Beto' })).toBeVisible();

    // Su puntero, con su nombre, donde lo tiene.
    const box = await canvas(guest).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');
    await guest.mouse.move(box.x + 300, box.y + 250);
    await guest.mouse.move(box.x + 320, box.y + 260, { steps: 4 });
    const cursor = page.locator('.presence__cursor[data-peer="Beto"]');
    await expect(cursor).toBeVisible();

    // Lo que elige se ve en su color.
    await layer(guest, 'Rectángulo 1').click();
    await expect(layer(guest, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.presence__selections polygon')).toHaveCount(1);

    // Si saca el puntero del lienzo, deja de verse.
    await guest.mouse.move(box.x - 100, box.y + 100);
    await expect(cursor).toHaveCount(0);

    // Al irse, su avatar desaparece.
    await guest.context().close();
    await expect(page.getByRole('button', { name: 'Seguir a Beto' })).toHaveCount(0);
    errors.check();
  });

  test('seguir a alguien: su vista y su página, hasta mover la propia', async ({
    page,
    browser,
  }) => {
    await openEditor(page);
    const link = await shareLink(page, 'Puede editar');
    const guest = await openAsGuest(browser, link);
    await rename(guest, 'Beto');

    await page.getByRole('button', { name: 'Seguir a Beto' }).click();
    await expect(page.getByTestId('siguiendo')).toContainText('Siguiendo a Beto');

    // Lo que hace con su vista se ve igual.
    await canvas(guest).focus();
    await guest.keyboard.press('ControlOrMeta+=');
    await expect(zoom(guest)).toHaveText('200 %');
    await expect(zoom(page)).toHaveText('200 %');

    // Y si cambia de página, también.
    await guest.getByRole('button', { name: 'Agregar página' }).click();
    await expect(page.getByRole('option', { name: 'Página 2', selected: true })).toBeVisible();

    // Mover la vista propia deja de seguir.
    await canvas(page).hover();
    await page.mouse.wheel(0, 200);
    await expect(page.getByTestId('siguiendo')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Seguir a Beto' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await guest.context().close();
  });

  test('Pizarra en vivo: presentar, temporizador y reacciones para todos (ADR 0068)', async ({
    page,
    browser,
  }) => {
    await openEditor(page);
    await page.getByRole('radio', { name: 'Pizarra' }).click();
    const link = await shareLink(page, 'Puede editar');
    const guest = await openAsGuest(browser, link);
    await rename(guest, 'Beto');
    // La Pizarra es un espacio aparte del archivo (ADR 0074): Beto entra a ella.
    await guest.getByRole('radio', { name: 'Pizarra' }).click();
    await expect(guest.getByRole('radio', { name: 'Pizarra' })).toBeChecked();

    // Beto presenta: los demás lo siguen solos.
    await guest.getByRole('button', { name: 'Herramientas de la sesión' }).click();
    await guest.getByRole('button', { name: 'Que todos me sigan' }).click();
    await expect(page.getByText('Beto está presentando')).toBeVisible();
    await expect(page.getByTestId('siguiendo')).toContainText('Siguiendo a Beto');

    // Su temporizador lo ven todos.
    await guest.getByRole('button', { name: '3 min' }).click();
    await expect(page.getByRole('timer')).toContainText(/0[23]:/);

    // Una reacción vuela también del otro lado.
    await guest.keyboard.press('Escape');
    await canvas(guest).click({ position: { x: 5, y: 300 } });
    await guest.keyboard.press('e');
    await canvas(guest).click({ position: { x: 400, y: 300 }, modifiers: ['Shift'] });
    await expect(page.locator('.reaction')).toHaveCount(1);
    await guest.context().close();
  });

  test('comentarios entre dos equipos, y quien solo ve los lee', async ({ page, browser }) => {
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    const edit = await shareLink(page, 'Puede editar');
    const view = await shareLink(page, 'Puede ver');

    await canvas(page).click({ position: { x: 500, y: 400 } });
    await page.keyboard.press('c');
    await canvas(page).click({ position: { x: 150, y: 150 } });
    await page.getByRole('textbox', { name: 'Agregar un comentario' }).fill('¿Te gusta?');
    await page.keyboard.press('Enter');

    // Quien puede editar lo ve y responde.
    const guest = await openAsGuest(browser, edit);
    await guest.getByRole('radio', { name: 'Comentar' }).click();
    const guestPanel = guest.getByRole('complementary', { name: 'Comentarios' });
    await guestPanel.getByRole('button', { name: /¿Te gusta\?/ }).click();
    const thread = guest.getByRole('region', { name: 'Hilo de comentarios' });
    await thread.getByRole('textbox', { name: 'Responder' }).fill('Mucho');
    await thread.getByRole('button', { name: 'Responder' }).click();
    await expect(page.getByRole('region', { name: 'Hilo de comentarios' })).toContainText('Mucho');

    // Quien solo ve, lo lee pero no puede responder.
    const viewer = await openAsGuest(browser, view);
    await viewer.getByRole('radio', { name: 'Comentar' }).click();
    await viewer
      .getByRole('complementary', { name: 'Comentarios' })
      .getByRole('button', { name: /¿Te gusta\?/ })
      .click();
    const viewerThread = viewer.getByRole('region', { name: 'Hilo de comentarios' });
    await expect(viewerThread).toContainText('Mucho');
    await expect(viewerThread).toContainText('Con permiso para ver no se puede comentar.');
    await expect(viewerThread.getByRole('textbox')).toHaveCount(0);
    await guest.context().close();
    await viewer.context().close();
  });

  test('el diálogo Compartir y los avatares no tienen fallas de accesibilidad graves', async ({
    page,
    browser,
    browserName,
  }) => {
    // Firefox (el navegador) se cuelga cuando axe recorre la barra superior (ver ADR 0022).
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe en la barra superior');
    const violations = async (include: string) => {
      const results = await new AxeBuilder({ page }).exclude('canvas').include(include).analyze();
      return results.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    };
    await openEditor(page);
    const link = await shareLink(page, 'Puede ver');
    await page.getByRole('button', { name: 'Compartir', exact: true }).click();
    await page.getByRole('button', { name: 'Copiar enlace' }).click();
    await expect(page.getByRole('textbox', { name: 'Enlace', exact: true })).toBeVisible();
    expect(await violations('[role="dialog"]')).toEqual([]);
    await page.getByRole('button', { name: 'Cerrar' }).click();

    const guest = await openAsGuest(browser, link);
    await rename(guest, 'Beto');
    await expect(page.getByRole('button', { name: 'Seguir a Beto' })).toBeVisible();
    expect(await violations('.topbar')).toEqual([]);
    await guest.context().close();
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
