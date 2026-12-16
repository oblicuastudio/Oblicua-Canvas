import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

const JOB = '11111111-1111-4111-8111-111111111111';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** OBLICUA AI simulado: responde las herramientas del puente sin gastar créditos reales. */
async function fakeOblicua(
  page: Page,
): Promise<{ calls: { name: string; args: Record<string, unknown> }[] }> {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let polls = 0;
  await page.route('**/api/oblicua', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const body = route.request().postDataJSON() as {
      id: number;
      params: { name: string; arguments: Record<string, unknown> };
    };
    calls.push({ name: body.params.name, args: body.params.arguments });
    const auth = route.request().headers().authorization ?? '';
    if (!auth.includes('obl_buena')) {
      return route.fulfill({
        status: 401,
        json: { jsonrpc: '2.0', error: { code: -32000, message: 'Clave inválida' }, id: null },
      });
    }
    const ajustes = (body.params.arguments.ajustes ?? {}) as { variantes?: number };
    const data: Record<string, unknown> = {
      oblicua_saldo: {
        disponibles: 340,
        clave: { tope_diario: 200, usados_hoy: 0, quedan_hoy: 200 },
      },
      oblicua_modelos: { imagen: [{ id: 'muestra', nombre: 'Muestra', conectado: true }] },
      oblicua_estimar: { modelo: 'Muestra', creditos: 7 * (ajustes.variantes ?? 1) },
      oblicua_generar_imagen: { id: JOB, estado: 'generando', progreso: '10%' },
      oblicua_trabajo:
        ++polls > 1
          ? {
              id: JOB,
              estado: 'completado',
              resultados: [
                {
                  indice: 0,
                  url: 'https://demo.supabase.co/storage/v1/object/sign/r/a.png?token=t',
                },
              ],
            }
          : { id: JOB, estado: 'generando', progreso: '50%' },
    };
    return route.fulfill({
      json: {
        jsonrpc: '2.0',
        id: body.id,
        result: { content: [{ type: 'text', text: JSON.stringify(data[body.params.name]) }] },
      },
    });
  });
  await page.route('https://demo.supabase.co/**', (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' }),
  );
  return { calls };
}

test.describe('OBLICUA AI', () => {
  test('conectar, ver el costo, generar, colocar en el lienzo y variar', async ({ page }) => {
    const { calls } = await fakeOblicua(page);
    await openEditor(page);
    await page.getByRole('button', { name: 'Usar OBLICUA AI' }).click();
    const panel = page.getByRole('region', { name: 'OBLICUA AI' });
    await panel.getByRole('tab', { name: 'Con créditos' }).click();

    await panel.getByLabel('Clave de OBLICUA AI').fill('obl_mala1234567');
    await panel.getByRole('button', { name: 'Conectar' }).click();
    await expect(panel.getByRole('alert')).toContainText('rechazó la clave');

    await panel.getByLabel('Clave de OBLICUA AI').fill('obl_buena1234567');
    await panel.getByText('Recordar en este dispositivo').click();
    await panel.getByRole('button', { name: 'Conectar' }).click();
    await expect(panel).toContainText('340 créditos');

    await panel.getByLabel('Describe la imagen').fill('Una empanada dorada');
    await panel
      .getByRole('radiogroup', { name: 'Cantidad de variantes' })
      .getByRole('radio', { name: '2' })
      .click();
    await expect(panel).toContainText('Cuesta 14 créditos con Muestra.');
    await panel.getByRole('button', { name: /Generar · 14/ }).click();
    await expect(
      panel.getByRole('list', { name: 'Imágenes generadas' }).getByRole('listitem'),
    ).toHaveCount(1);
    const generate = calls.find((c) => c.name === 'oblicua_generar_imagen');
    expect(generate?.args).toMatchObject({
      prompt: 'Una empanada dorada',
      variantes: 2,
      max_creditos: 14,
    });

    await panel.getByRole('button', { name: 'Colocar en el lienzo' }).click();
    await expect(page.getByRole('row', { name: 'Una empanada dorada' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Variar esta imagen' }).first()).toBeVisible();
    // La clave no quedó guardada (se desmarcó "Recordar").
    expect(
      await page.evaluate(() => localStorage.getItem('oblicua-canvas.oblicua-ai.clave')),
    ).toBeNull();
  });

  test('más de 50 créditos pide aceptar el costo', async ({ page }) => {
    await fakeOblicua(page);
    await page.route('**/api/oblicua', async (route) => {
      const body = route.request().postDataJSON() as { id: number; params: { name: string } };
      const data: Record<string, unknown> = {
        oblicua_saldo: { disponibles: 500 },
        oblicua_modelos: { imagen: [] },
        oblicua_estimar: { modelo: 'Caro', creditos: 80 },
      };
      return route.fulfill({
        json: {
          jsonrpc: '2.0',
          id: body.id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data[body.params.name] ?? {}) }],
          },
        },
      });
    });
    await openEditor(page);
    await page.getByRole('button', { name: 'Usar OBLICUA AI' }).click();
    const panel = page.getByRole('region', { name: 'OBLICUA AI' });
    await panel.getByRole('tab', { name: 'Con créditos' }).click();
    await panel.getByLabel('Clave de OBLICUA AI').fill('obl_buena1234567');
    await panel.getByText('Recordar en este dispositivo').click();
    await panel.getByRole('button', { name: 'Conectar' }).click();
    await panel.getByLabel('Describe la imagen').fill('Un póster gigante');
    await expect(panel).toContainText('Cuesta 80 créditos');
    const generar = panel.getByRole('button', { name: /Generar · 80/ });
    await expect(generar).toBeDisabled();
    await panel.getByText('Acepto gastar 80 créditos en este pedido').click();
    await expect(generar).toBeEnabled();
  });
});
