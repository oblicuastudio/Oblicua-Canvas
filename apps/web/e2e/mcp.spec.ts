import { expect, test } from '@playwright/test';
import { collectErrors, createWith, layer, openEditor } from './helpers';

/**
 * MCP (ADR 0071): desde Compartir se conecta un agente, y con esa dirección el MCP del servidor
 * de sync (el de Node que levanta Playwright) lee el documento vivo de la sala.
 */
test.describe('MCP', () => {
  test('"Conectar un agente" da una dirección con la que el MCP lee el archivo', async ({
    page,
    request,
  }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 'r', 120, 120);
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();

    await page.getByRole('button', { name: 'Compartir', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Compartir' });
    await dialog.getByRole('button', { name: 'Compartir con un enlace' }).click();
    await expect(dialog.getByText('Conectado')).toBeVisible();
    await dialog.getByRole('button', { name: 'Conectar un agente (MCP)' }).click();
    const address = dialog.getByRole('textbox', { name: /^Dirección MCP \(puede ver\)/ });
    await expect(address).toHaveValue(/^http:\/\/localhost:8787\/mcp\/v1\./);
    await expect(dialog.locator('.share__command')).toContainText(
      'claude mcp add --transport http',
    );
    const url = await address.inputValue();

    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const response = await request.post(url, {
        data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
      });
      expect(response.status()).toBe(200);
      const body = (await response.json()) as { result: { content: { text: string }[] } };
      return body.result.content[0]?.text ?? '';
    };
    // El editor sube el documento a la sala al compartir; el MCP lo lee de ahí.
    await expect.poll(() => call('find_nodes', { type: 'rectangle' })).toContain('"Rectángulo 1"');
    expect(await call('get_document')).toContain('Páginas:');
    errors.check();
  });
});
