import { expect, test } from '@playwright/test';
import { canvas, collectErrors, layer, openEditor } from './helpers';

/** Panel de Recursos (ADR 0076): formas, íconos y textos con un clic, y las variables. */
test.describe('recursos', () => {
  // Sin salir a internet: Iconify responde siempre lo mismo.
  test.beforeEach(async ({ page }) => {
    await page.route('https://api.iconify.design/**', (route) => {
      const url = new URL(route.request().url());
      const json =
        url.pathname === '/search'
          ? {
              icons: ['prueba:rocket'],
              total: 1,
              collections: {
                prueba: {
                  name: 'Colección de prueba',
                  author: { name: 'Ana' },
                  license: { title: 'CC BY 4.0', spdx: 'CC-BY-4.0' },
                },
              },
            }
          : {
              prefix: 'prueba',
              width: 24,
              height: 24,
              icons: {
                rocket: {
                  body: '<g fill="none" stroke="currentColor" stroke-width="2"><path d="M2 2h20v20H2z"/></g>',
                },
              },
            };
      return route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
  });

  test('buscar un ícono en Iconify e insertarlo como vector', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    const left = page.getByRole('complementary', { name: 'Capas' });
    await left.getByRole('tab', { name: 'Recursos' }).click();
    const asked = page.waitForRequest(/api\.iconify\.design\/search\?query=flower/);
    await left.getByRole('searchbox', { name: 'Buscar elementos' }).fill('flores');
    await asked;
    await left
      .getByRole('button', { name: 'Insertar el ícono rocket de Colección de prueba' })
      .click();
    await left.getByRole('tab', { name: 'Capas' }).click();
    await expect(layer(page, 'rocket')).toBeVisible();
    errors.check();
  });

  test('arrastrar recursos: entran donde se sueltan, dentro del marco', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    const area = await canvas(page).boundingBox();
    if (!area) throw new Error('sin lienzo');
    // Un marco que no está en el origen.
    await page.keyboard.press('f');
    await page.mouse.move(area.x + 200, area.y + 200);
    await page.mouse.down();
    await page.mouse.move(area.x + 500, area.y + 500, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('Escape');

    const left = page.getByRole('complementary', { name: 'Capas' });
    await left.getByRole('tab', { name: 'Recursos' }).click();
    const drag = async (name: string, x: number, y: number) => {
      const box = await left.getByRole('button', { name }).boundingBox();
      if (!box) throw new Error(`sin ${name}`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 6 });
      await page.mouse.up();
    };
    const target = { x: area.x + 350, y: area.y + 350 };
    await drag('Insertar Estrella', target.x, target.y);
    // Queda centrada donde se soltó.
    await page.mouse.click(target.x, target.y);
    const right = page.getByRole('complementary', { name: 'Propiedades' });
    const value = async (name: string) =>
      Number.parseFloat(await right.getByRole('textbox', { name, exact: true }).inputValue());
    expect((await value('Posición X')) + (await value('Ancho')) / 2).toBeCloseTo(350, -1);
    expect((await value('Posición Y')) + (await value('Alto')) / 2).toBeCloseTo(350, -1);
    await left.getByRole('tab', { name: 'Capas' }).click();
    await expect(layer(page, 'Estrella 1')).toHaveAttribute('aria-level', '2');

    // Soltar fuera del lienzo no agrega nada, y un arrastre no cuenta como clic.
    await left.getByRole('tab', { name: 'Recursos' }).click();
    const tile = await left.getByRole('button', { name: 'Insertar Elipse' }).boundingBox();
    if (!tile) throw new Error('sin elipse');
    await drag('Insertar Elipse', tile.x + 10, tile.y + 120);
    await left.getByRole('tab', { name: 'Capas' }).click();
    await expect(layer(page, 'Elipse 1')).toHaveCount(0);
    errors.check();
  });

  test('los plugins incluidos están a un clic, sin cuenta ni instalación', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    const left = page.getByRole('complementary', { name: 'Capas' });
    await left.getByRole('tab', { name: 'Recursos' }).click();
    await left.getByRole('tab', { name: 'Plugins' }).click();
    const plugins = left.getByRole('tabpanel', { name: 'Plugins' });
    const windows = page.getByRole('region', { name: /^Plugin:/ });

    // El buscador también entiende otras palabras.
    const search = plugins.getByRole('searchbox', { name: 'Buscar plugins' });
    await search.fill('mockup');
    await expect(plugins.getByRole('button', { name: /^Maqueta de dispositivo/ })).toBeVisible();
    await expect(plugins.getByRole('button', { name: /^Gráfico/ })).toHaveCount(0);
    await search.fill('');

    // Un gráfico, con los datos que propone la ventana.
    await plugins.getByRole('button', { name: /^Gráfico/ }).click();
    await page.frameLocator('iframe[title="Gráfico"]').getByLabel('Dona').check();
    await page
      .frameLocator('iframe[title="Gráfico"]')
      .getByRole('button', { name: 'Crear el gráfico' })
      .click();
    await expect(windows).toHaveCount(0);

    // Un QR.
    await plugins.getByRole('button', { name: /^Código QR/ }).click();
    const qr = page.frameLocator('iframe[title="Código QR"]');
    await qr.getByLabel('Enlace o texto').fill('https://example.com');
    await qr.getByRole('button', { name: 'Crear el QR' }).click();
    await expect(windows).toHaveCount(0);

    // Las formas mandan lo que se ve en la vista previa.
    await plugins.getByRole('button', { name: /^Manchas y ondas/ }).click();
    const shapes = page.frameLocator('iframe[title="Manchas y ondas"]');
    await expect(shapes.locator('#path')).toHaveAttribute('d', /^M.+Z$/);
    await shapes.getByRole('button', { name: 'Crear' }).click();
    await expect(windows).toHaveCount(0);

    await left.getByRole('tab', { name: 'Capas' }).click();
    await expect(layer(page, 'Gráfico de dona')).toBeVisible();
    await expect(layer(page, 'Código QR')).toBeVisible();
    await expect(layer(page, 'Mancha')).toBeVisible();
    errors.check();
  });

  test('insertar una forma, un ícono y un texto desde Recursos', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    const left = page.getByRole('complementary', { name: 'Capas' });
    await left.getByRole('tab', { name: 'Recursos' }).click();

    await left.getByRole('button', { name: 'Insertar Estrella' }).click();
    await left.getByRole('searchbox', { name: 'Buscar elementos' }).fill('casa');
    await expect(left.getByRole('button', { name: /^Insertar el ícono/ })).toHaveCount(1);
    await left.getByRole('button', { name: 'Insertar el ícono House' }).click();

    await left.getByRole('tab', { name: 'Texto' }).click();
    await left
      .getByRole('tabpanel', { name: 'Texto' })
      .getByRole('button', { name: 'Título', exact: true })
      .click();

    await left.getByRole('tab', { name: 'Marca' }).click();
    await expect(left.getByText(/Los colores de la marca son los estilos de color/)).toBeVisible();

    await left.getByRole('tab', { name: 'Capas' }).click();
    await expect(layer(page, 'Estrella 1')).toBeVisible();
    await expect(layer(page, 'House')).toBeVisible();
    await expect(layer(page, 'Título')).toBeVisible();

    // La pestaña Variables del panel derecho invita a crear las primeras.
    const right = page.getByRole('complementary', { name: 'Propiedades' });
    await right.getByRole('tab', { name: 'Variables' }).click();
    await expect(right.getByText('Todavía no hay variables')).toBeVisible();
    errors.check();
  });
});
