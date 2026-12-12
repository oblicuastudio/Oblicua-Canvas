import { expect, test } from '@playwright/test';
import {
  BACKGROUND,
  canvas,
  collectErrors,
  createWith,
  expectPixel,
  openEditor,
  openMenu,
  SHAPE,
} from './helpers';

/** Contornos, vista previa y grilla de píxeles (H35, ADR 0051). */
test.describe('opciones de vista', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('Ctrl/⌘+Y muestra los contornos sin el relleno y vuelve con el mismo atajo', async ({
    page,
  }) => {
    await createWith(page, 'r', 100, 100);
    await expectPixel(page, 150, 150, SHAPE);

    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+y');
    await expectPixel(page, 150, 150, BACKGROUND);

    // Rehacer ya no usa Ctrl/⌘+Y: el documento no cambió.
    await page.keyboard.press('ControlOrMeta+y');
    await expectPixel(page, 150, 150, SHAPE);
  });

  test('el menú Ver alterna las opciones y las marca', async ({ page }) => {
    await createWith(page, 'r', 100, 100);
    await openMenu(page, 'Ver');
    const outlines = page.getByRole('menuitemcheckbox', { name: /Modo contornos/ });
    await expect(outlines).toHaveAttribute('aria-checked', 'false');
    await outlines.click();
    await expect(outlines).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expectPixel(page, 150, 150, BACKGROUND);

    // La vista previa de píxeles a 100 % dibuja igual que siempre.
    await openMenu(page, 'Ver');
    await page.getByRole('menuitemcheckbox', { name: /Modo contornos/ }).click();
    await page.getByRole('menuitemcheckbox', { name: /Vista previa de píxeles/ }).click();
    await expect(
      page.getByRole('menuitemcheckbox', { name: /Vista previa de píxeles/ }),
    ).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expectPixel(page, 150, 150, SHAPE);
  });
});
