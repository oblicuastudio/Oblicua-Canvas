import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { collectErrors, createWith, layer, openEditor } from './helpers';

/** Exportación de código (H23): HTML + CSS y React desde el modo desarrollador. */

const inspect = (page: Page) => page.getByRole('complementary', { name: 'Inspeccionar' });

type Language = 'CSS' | 'HTML + CSS' | 'React' | 'Roblox (Luau)' | 'Unity (UI Toolkit)' | 'Flutter';

async function chooseLanguage(page: Page, label: Language): Promise<void> {
  await inspect(page)
    .getByRole('button', { name: /Lenguaje/ })
    .click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

async function frameWithRectangle(page: Page): Promise<void> {
  await openEditor(page);
  await createWith(page, 'f', 100, 100);
  await createWith(page, 'r', 120, 120);
  await layer(page, 'Marco 1').click();
}

test.describe('código', () => {
  test('una capa con lo que tiene adentro, en React y en HTML, y el .zip', async ({ page }) => {
    const errors = collectErrors(page);
    await frameWithRectangle(page);
    await page.getByRole('button', { name: /modo desarrollador/ }).click();

    await chooseLanguage(page, 'React');
    const code = page.getByTestId('codigo');
    await expect(code).toContainText("import styles from './Marco1.module.css';");
    await expect(code).toContainText('export function Marco1() {');
    await expect(code).toContainText('<div className={styles.rectangulo1} />');
    await expect(page.getByTestId('codigo-css')).toContainText('.rectangulo1 {');

    await chooseLanguage(page, 'HTML + CSS');
    await expect(code).toContainText('<div class="marco1">');
    await expect(code).toContainText('<div class="rectangulo1"></div>');
    await expect(page.getByTestId('codigo-css')).toContainText('position: absolute;');

    const downloading = page.waitForEvent('download');
    await inspect(page).getByRole('button', { name: 'Descargar .zip' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('html.zip');
    expect(
      readFileSync(await download.path())
        .subarray(0, 2)
        .toString(),
    ).toBe('PK');
    errors.check();
  });

  test('Roblox, Unity y Flutter, sobre la misma representación', async ({ page }) => {
    await frameWithRectangle(page);
    await page.getByRole('button', { name: /modo desarrollador/ }).click();
    const code = page.getByTestId('codigo');

    await chooseLanguage(page, 'Roblox (Luau)');
    await expect(code).toContainText('local _screen = Instance.new("ScreenGui")');
    await expect(code).toContainText('local rectangulo1 = Instance.new("Frame")');

    await chooseLanguage(page, 'Unity (UI Toolkit)');
    await expect(code).toContainText('<ui:UXML xmlns:ui="UnityEngine.UIElements">');
    await expect(page.getByTestId('codigo-css')).toContainText('.marco1 {');

    await chooseLanguage(page, 'Flutter');
    await expect(code).toContainText('class Marco1 extends StatelessWidget {');
    await expect(code).toContainText('Positioned(');
  });

  test('una instancia de un componente de código va como ese componente en React', async ({
    page,
  }) => {
    await frameWithRectangle(page);
    await page.keyboard.press('ControlOrMeta+Alt+KeyK');
    const bindings = page.getByRole('region', { name: 'Código', exact: true });
    await bindings
      .getByRole('textbox', { name: 'Paquete del componente de código' })
      .fill('@acme/ui');
    await page.keyboard.press('Enter');
    await bindings
      .getByRole('textbox', { name: 'Nombre del componente de código' })
      .fill('Tarjeta');
    await page.keyboard.press('Enter');
    await expect(
      bindings.getByRole('textbox', { name: 'Nombre del componente de código' }),
    ).toHaveValue('Tarjeta');

    await page
      .getByRole('region', { name: 'Componente' })
      .getByRole('button', { name: 'Crear una instancia' })
      .click();
    await expect(page.getByRole('region', { name: 'Instancia' })).toBeVisible();
    await page.getByRole('button', { name: /modo desarrollador/ }).click();
    await chooseLanguage(page, 'React');
    const code = page.getByTestId('codigo');
    await expect(code).toContainText('import { Tarjeta } from "@acme/ui";');
    await expect(code).toContainText('<Tarjeta className={styles.marco1} />');
  });
});
