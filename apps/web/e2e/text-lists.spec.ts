import { expect, type Page, test } from '@playwright/test';
import { collectErrors, createWith, openEditor } from './helpers';

/** El campo oculto que recibe el teclado mientras se edita un texto. */
const editor = (page: Page) => page.getByRole('textbox', { name: /^Editar el texto/ });

/** Listas en el texto (ADR 0069): escribir "- " o "1. ", Enter, Tab y el panel. */
test.describe('listas en el texto', () => {
  test('empezar con "- ", seguir con Enter, bajar con Tab y salir con Enter', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await createWith(page, 't', 150, 150);
    await expect(editor(page)).toBeFocused();

    await page.keyboard.type('Compras');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- Leche');
    // El guion y el espacio no quedan: el párrafo pasó a ser un ítem.
    await expect.poll(() => editor(page).inputValue()).toBe('Compras\nLeche');
    const lists = page.getByRole('radiogroup', { name: 'Lista' });
    await expect(lists.getByRole('radio', { name: 'Lista con viñetas' })).toBeChecked();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Entera');
    // Tab no escribe una tabulación en una lista: cambia el nivel.
    await expect.poll(() => editor(page).inputValue()).toBe('Compras\nLeche\nEntera');
    await expect(page.getByRole('button', { name: 'Menos sangría' })).toBeEnabled();

    // Enter en un ítem vacío sube de nivel y, otra vez, sale de la lista.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Listo');
    await expect.poll(() => editor(page).inputValue()).toBe('Compras\nLeche\nEntera\nListo');
    await expect(lists.getByRole('radio', { name: 'Sin lista' })).toBeChecked();

    // Ctrl/⌘+Mayús+7: numerada.
    await page.keyboard.press('ControlOrMeta+Shift+Digit7');
    await expect(lists.getByRole('radio', { name: 'Lista numerada' })).toBeChecked();
    errors.check();
  });
});
