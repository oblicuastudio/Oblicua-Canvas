import { expect, test } from '@playwright/test';
import { canvas, collectErrors, openEditor } from './helpers';

/** Temporizador y votación de la Pizarra (W7, ADR 0068). */
test.describe('herramientas de la sesión', () => {
  test('temporizador y una votación de punta a punta', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await page.getByRole('radio', { name: 'Pizarra' }).click();

    // Una nota para votar.
    await canvas(page).click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('s');
    await canvas(page).click({ position: { x: 400, y: 320 } });
    await page.keyboard.type('Idea para votar');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // Temporizador de un minuto: aparece abajo y se puede detener.
    await page.getByRole('button', { name: 'Herramientas de la sesión' }).click();
    await page.getByRole('button', { name: '1 min' }).click();
    await expect(page.getByRole('timer')).toContainText('01:00');

    // Votación con un voto por persona.
    await page
      .getByRole('radiogroup', { name: 'Votos por persona' })
      .getByRole('radio', { name: '1 voto' })
      .click();
    await page.getByRole('button', { name: 'Empezar la votación' }).click();
    await expect(page.getByTestId('votacion')).toContainText('Te queda 1 voto');
    await canvas(page).click({ position: { x: 400, y: 320 } });
    await expect(page.getByTestId('votacion')).toContainText('Ya usaste tus votos');

    await page.getByTestId('votacion').getByRole('button', { name: 'Terminar' }).click();
    const results = page.getByTestId('resultados');
    await expect(results).toContainText('Idea para votar');
    await results.getByRole('button', { name: 'Poner en la pizarra' }).click();
    await expect(page.getByRole('row', { name: '1 voto' })).toHaveCount(1);

    await page.getByRole('timer').getByRole('button', { name: 'Detener' }).click();
    await expect(page.getByRole('timer')).toHaveCount(0);
    errors.check();
  });
});
