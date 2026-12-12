import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import {
  canvas,
  collectErrors,
  createWith,
  layer,
  mainMenu,
  openEditor,
  openMenu,
} from './helpers';

/** Plugins (H26): menú, ejecución en el sandbox, interfaz en iframe, importar y quitar. */

const menu = (page: Page) => ({ click: () => openMenu(page, 'Plugins') });
const item = (page: Page, name: string) => page.getByRole('menuitem', { name });
const toast = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });
const errorToast = (page: Page, text: string | RegExp) =>
  page.getByRole('alert').filter({ hasText: text });

async function runFromMenu(page: Page, name: string): Promise<void> {
  await menu(page).click();
  await item(page, name).click();
}

const MANIFEST = {
  id: 'prueba.hola',
  name: 'Hola plugin',
  version: '1.2.3',
  main: 'code.js',
  author: 'Quien prueba',
  description: 'Saluda y se va.',
  network: ['https://api.ejemplo.com'],
  access: 'document',
};

const file = (name: string, content: string, mimeType = 'application/json') => ({
  name,
  mimeType,
  buffer: Buffer.from(content),
});

async function importFiles(
  page: Page,
  files: ReturnType<typeof file>[],
  from: 'menu' | 'dialog' = 'menu',
): Promise<void> {
  const choosing = page.waitForEvent('filechooser');
  if (from === 'menu') {
    await menu(page).click();
    await item(page, 'Importar plugin desde archivos…').click();
  } else {
    await page.getByRole('button', { name: 'Importar desde archivos…' }).click();
  }
  await (await choosing).setFiles(files);
}

async function seriousViolations(page: Page, include: string): Promise<string[]> {
  const results = await new AxeBuilder({ page }).include(include).analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test.describe('plugins', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('renombrar en secuencia: cambia los nombres, avisa, se deshace y se repite con el atajo', async ({
    page,
  }) => {
    await openEditor(page);
    await createWith(page, 'o', 120, 100);
    await createWith(page, 'r', 120, 300);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+a');

    await runFromMenu(page, 'Renombrar en secuencia');
    await expect(layer(page, 'Elipse 1')).toBeVisible();
    await expect(layer(page, 'Elipse 2')).toBeVisible();
    await expect(layer(page, 'Rectángulo 1')).toHaveCount(0);
    await expect(toast(page, '2 capas renombradas')).toBeVisible();
    // El plugin se cerró solo y no queda ninguna ventana.
    await expect(page.getByRole('region', { name: /^Plugin:/ })).toHaveCount(0);
    // Los avisos se van solos a los 3 segundos.
    await expect(toast(page, '2 capas renombradas')).toHaveCount(0, { timeout: 6000 });

    // Todo el plugin es un paso del historial.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
    await expect(layer(page, 'Elipse 2')).toHaveCount(0);

    // Ctrl/⌘+Alt+P vuelve a ejecutar el último.
    await page.keyboard.press('ControlOrMeta+Alt+p');
    await expect(layer(page, 'Elipse 2')).toBeVisible();
    await expect(toast(page, '2 capas renombradas')).toBeVisible();
  });

  test('el motor de plugins (QuickJS) no se baja hasta que se abre el menú o se ejecuta uno', async ({
    page,
  }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    const engine = () =>
      requested.filter((url) => /runtime-.*.js|emscripten-module.*.wasm/.test(url));
    await openEditor(page);
    expect(engine()).toEqual([]);
    await menu(page).click();
    await expect(item(page, 'Renombrar en secuencia')).toBeVisible();
    await item(page, 'Renombrar en secuencia').click();
    await expect(errorToast(page, /capas a renombrar/)).toBeVisible();
    expect(engine().some((url) => url.endsWith('.wasm'))).toBe(true);
  });

  test('sin selección, el plugin avisa con un error rojo', async ({ page }) => {
    await openEditor(page);
    await runFromMenu(page, 'Renombrar en secuencia');
    await expect(errorToast(page, /capas a renombrar/)).toBeVisible();
  });

  test('grilla de rectángulos: la interfaz en un iframe crea el marco y se cierra', async ({
    page,
  }) => {
    await openEditor(page);
    await runFromMenu(page, 'Grilla de rectángulos');
    const panel = page.getByRole('region', { name: 'Plugin: Grilla de rectángulos' });
    await expect(panel).toBeVisible();
    // Un iframe aislado: scripts sí, mismo origen no.
    await expect(panel.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    const box = await panel.locator('iframe').boundingBox();
    expect(box?.width).toBe(260);
    expect(box?.height).toBe(280);

    const form = page.frameLocator('iframe[title="Grilla de rectángulos"]');
    await form.getByLabel('Filas').fill('2');
    await form.getByLabel('Columnas').fill('6');
    await form.getByRole('button', { name: 'Crear' }).click();

    await expect(layer(page, 'Grilla')).toBeVisible();
    await expect(toast(page, 'Grilla de 2 × 6 creada')).toBeVisible();
    await expect(panel).toHaveCount(0);
    // 12 celdas dentro del marco.
    await page.getByRole('button', { name: 'Desplegar Grilla' }).click();
    await expect(page.getByRole('row', { name: /^Celda \d+-\d+$/ })).toHaveCount(12);
  });

  test('la ventana se cierra con ×, con Esc y al ejecutar otro plugin', async ({ page }) => {
    await openEditor(page);
    const panel = page.getByRole('region', { name: 'Plugin: Grilla de rectángulos' });

    await runFromMenu(page, 'Grilla de rectángulos');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Cerrar el plugin Grilla de rectángulos' }).click();
    await expect(panel).toHaveCount(0);

    await runFromMenu(page, 'Grilla de rectángulos');
    await expect(panel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    // Ejecutar otro cierra el que corre.
    await runFromMenu(page, 'Grilla de rectángulos');
    await expect(panel).toBeVisible();
    await runFromMenu(page, 'Renombrar en secuencia');
    await expect(panel).toHaveCount(0);
  });

  test('la ventana se arrastra por el encabezado', async ({ page }) => {
    await openEditor(page);
    await runFromMenu(page, 'Grilla de rectángulos');
    const panel = page.getByRole('region', { name: 'Plugin: Grilla de rectángulos' });
    await expect(panel).toBeVisible();
    const before = await panel.boundingBox();
    const title = panel.getByText('Plugin: Grilla de rectángulos');
    const grip = await title.boundingBox();
    if (!before || !grip) throw new Error('Sin ventana');
    await page.mouse.move(grip.x + 10, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x - 90, grip.y + grip.height / 2 - 60, { steps: 6 });
    await page.mouse.up();
    const after = await panel.boundingBox();
    expect(Math.round((after?.x ?? 0) - before.x)).toBe(-100);
    expect(Math.round((after?.y ?? 0) - before.y)).toBe(-60);
  });

  test('importar un plugin desde archivos: queda en el menú, sobrevive a recargar, corre y se quita', async ({
    page,
  }) => {
    await openEditor(page);
    await importFiles(page, [
      file('manifest.json', JSON.stringify(MANIFEST)),
      file('code.js', "oblicua.notify('hola'); oblicua.closePlugin();", 'text/javascript'),
    ]);
    await expect(toast(page, 'Plugin «Hola plugin» instalado')).toBeVisible();

    await menu(page).click();
    await expect(item(page, 'Hola plugin')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    await runFromMenu(page, 'Hola plugin');
    await expect(toast(page, /^hola$/)).toBeVisible();

    // Administrar: los datos del manifiesto y quitarlo.
    await menu(page).click();
    await item(page, 'Administrar plugins…').click();
    const dialog = page.getByRole('dialog', { name: 'Plugins' });
    const row = dialog.getByRole('listitem').filter({ hasText: 'Hola plugin' });
    await expect(row).toContainText('1.2.3');
    await expect(row).toContainText('Quien prueba');
    await expect(row).toContainText('Todo el documento');
    await expect(row).toContainText('https://api.ejemplo.com');
    // Los de ejemplo no se pueden quitar.
    const example = dialog.getByRole('listitem').filter({ hasText: 'Grilla de rectángulos' });
    await expect(example).toContainText('Solo la página actual');
    await expect(example).toContainText('Sin acceso a la red');
    await expect(example.getByRole('button', { name: /^Quitar/ })).toHaveCount(0);

    await row.getByRole('button', { name: 'Quitar Hola plugin' }).click();
    await expect(row).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await menu(page).click();
    await expect(item(page, 'Hola plugin')).toHaveCount(0);
    await expect(item(page, 'Renombrar en secuencia')).toBeVisible();
  });

  test('importar el mismo id otra vez lo actualiza', async ({ page }) => {
    await openEditor(page);
    const code = (text: string) => file('code.js', `oblicua.notify('${text}');`, 'text/javascript');
    await importFiles(page, [file('manifest.json', JSON.stringify(MANIFEST)), code('uno')]);
    await expect(toast(page, 'Plugin «Hola plugin» instalado')).toBeVisible();
    await importFiles(page, [
      file('manifest.json', JSON.stringify({ ...MANIFEST, version: '2.0.0' })),
      code('dos'),
    ]);
    await expect(toast(page, 'Plugin «Hola plugin» actualizado')).toBeVisible();

    await menu(page).click();
    await expect(item(page, 'Hola plugin')).toHaveCount(1);
    await item(page, 'Administrar plugins…').click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Hola plugin' })).toContainText(
      '2.0.0',
    );
    // Limpieza: IndexedDB queda por perfil de prueba, pero igual lo quitamos.
    await page.getByRole('button', { name: 'Quitar Hola plugin' }).click();
  });

  test('un manifiesto inválido o un archivo que falta se informa como error', async ({ page }) => {
    await openEditor(page);
    await importFiles(page, [file('manifest.json', JSON.stringify({ ...MANIFEST, id: 'MAL ID' }))]);
    await expect(errorToast(page, /No se pudo importar el plugin: .*"id"/)).toBeVisible();

    await importFiles(page, [file('manifest.json', JSON.stringify(MANIFEST))]);
    await expect(errorToast(page, /Falta el archivo code\.js/)).toBeVisible();

    await importFiles(page, [
      file('manifest.json', JSON.stringify({ ...MANIFEST, id: 'oblicua.ejemplo-grilla' })),
      file('code.js', '1', 'text/javascript'),
    ]);
    await expect(errorToast(page, /plugin incluido/)).toBeVisible();

    await menu(page).click();
    await expect(item(page, 'Hola plugin')).toHaveCount(0);
  });

  test('un plugin que falla muestra el error y no deja cambios', async ({ page }) => {
    await openEditor(page);
    await importFiles(page, [
      file('manifest.json', JSON.stringify({ ...MANIFEST, id: 'prueba.roto', name: 'Roto' })),
      file(
        'code.js',
        "oblicua.create('rectangle', { name: 'Fantasma' }); throw new Error('algo salió mal');",
        'text/javascript',
      ),
    ]);
    await expect(toast(page, 'Plugin «Roto» instalado')).toBeVisible();
    await runFromMenu(page, 'Roto');
    await expect(errorToast(page, /El plugin «Roto» falló: algo salió mal/)).toBeVisible();
    await expect(layer(page, 'Fantasma')).toHaveCount(0);
    await expect(page.getByRole('region', { name: /^Plugin:/ })).toHaveCount(0);

    await menu(page).click();
    await item(page, 'Administrar plugins…').click();
    await page.getByRole('button', { name: 'Quitar Roto' }).click();
  });

  test('accesibilidad: menú con el teclado, ventana, avisos y administración', async ({
    page,
    browserName,
  }) => {
    // Firefox se cuelga cuando axe recorre la barra superior (ADR 0022).
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe en la barra superior');
    await openEditor(page);
    // Plugins es un submenú del menú del archivo (ADR 0062).
    await mainMenu(page).focus();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    await expect(item(page, 'Plugins')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(item(page, 'Grilla de rectángulos')).toBeVisible();
    expect(await seriousViolations(page, '.file-menu__popover')).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(mainMenu(page)).toBeFocused();

    await runFromMenu(page, 'Renombrar en secuencia');
    await expect(errorToast(page, /capas a renombrar/)).toBeVisible();
    expect(await seriousViolations(page, '.plugin-toasts')).toEqual([]);

    await runFromMenu(page, 'Grilla de rectángulos');
    await expect(page.getByRole('region', { name: 'Plugin: Grilla de rectángulos' })).toBeFocused();
    expect(await seriousViolations(page, '.plugin-panel')).toEqual([]);
    await page.keyboard.press('Escape');

    await menu(page).click();
    await item(page, 'Administrar plugins…').click();
    await expect(page.getByRole('dialog', { name: 'Plugins' })).toBeVisible();
    expect(await seriousViolations(page, '.plugins__modal')).toEqual([]);
  });

  test('con un enlace de solo lectura, ejecutar queda deshabilitado', async ({ page }) => {
    await openEditor(page);
    // Modo desarrollador = solo lectura (Mayús+D).
    await canvas(page).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Shift+d');
    await menu(page).click();
    await expect(item(page, 'Renombrar en secuencia')).toBeDisabled();
    await expect(item(page, 'Ejecutar el último')).toBeDisabled();
    await expect(item(page, 'Administrar plugins…')).toBeEnabled();
  });
});
