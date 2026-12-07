import { expect, type Page, test } from '@playwright/test';
import { canvas, collectErrors, createWith, layer, openEditor } from './helpers';

/** El campo oculto que recibe el teclado mientras se edita un texto. */
const editor = (page: Page) => page.getByRole('textbox', { name: /^Editar el texto/ });

/** Contenido del texto según el documento (lo que se guarda), no el campo. */
async function characters(page: Page): Promise<string> {
  return editor(page).inputValue();
}

async function startTyping(page: Page): Promise<void> {
  // La herramienta Texto: un clic crea un texto vacío y ya se puede escribir.
  await createWith(page, 't', 150, 150);
  await expect(editor(page)).toBeFocused();
}

/**
 * Edición de texto en el lienzo (H7): escribir, mover el cursor, seleccionar, IME,
 * portapapeles, deshacer y estilos por tramo.
 */
test.describe('edición de texto', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('crear con la herramienta Texto y escribir; Esc termina', async ({ page }) => {
    await startTyping(page);
    await page.keyboard.type('Hola ñandú');
    await expect.poll(() => characters(page)).toBe('Hola ñandú');
    await expect(layer(page, 'Texto 1')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await page.keyboard.type('chau');
    await expect.poll(() => characters(page)).toBe('Hola ñandú\nchau');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    await expect(layer(page, 'Texto 1')).toHaveAttribute('aria-selected', 'true');
    // El alto se midió con las dos líneas.
    const height = Number(
      await page.getByRole('complementary').getByRole('textbox', { name: 'Alto' }).inputValue(),
    );
    expect(height).toBe(44);
  });

  test('un texto que queda vacío se borra al terminar', async ({ page }) => {
    await startTyping(page);
    await page.keyboard.press('Escape');
    await expect(layer(page, 'Texto 1')).toHaveCount(0);
  });

  test('mover el cursor, seleccionar y reemplazar; deshacer de a un paso', async ({ page }) => {
    await startTyping(page);
    await page.keyboard.type('uno dos tres');
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.type('UNO');
    await expect.poll(() => characters(page)).toBe('UNO dos tres');
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace');
    await expect.poll(() => characters(page)).toBe('UNO dos tre');

    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => characters(page)).toBe('UNO dos tres');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => characters(page)).toBe('uno dos tres');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(() => characters(page)).toBe('UNO dos tres');
    // Seguir escribiendo después de deshacer.
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('nuevo');
    await expect.poll(() => characters(page)).toBe('nuevo');
  });

  test('IME: lo que se compone entra al texto', async ({ page, browserName }) => {
    await startTyping(page);
    await page.keyboard.type('a ');
    if (browserName === 'chromium') {
      // Un IME real (japonés) por el protocolo de Chrome.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 });
      await cdp.send('Input.imeSetComposition', {
        text: 'にほ',
        selectionStart: 2,
        selectionEnd: 2,
      });
      await cdp.send('Input.insertText', { text: '日本' });
    } else {
      // Firefox y WebKit no exponen un IME: se simulan sus eventos sobre el campo.
      await editor(page).evaluate((element) => {
        const input = element as HTMLTextAreaElement;
        input.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
        for (const text of ['に', 'にほ']) {
          input.setRangeText(text, 2, input.value.length, 'end');
          input.dispatchEvent(new InputEvent('input', { data: text, isComposing: true }));
        }
        input.setRangeText('日本', 2, input.value.length, 'end');
        input.dispatchEvent(new InputEvent('input', { data: '日本', isComposing: true }));
        input.dispatchEvent(new CompositionEvent('compositionend', { data: '日本' }));
      });
    }
    await expect.poll(() => characters(page)).toBe('a 日本');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => characters(page)).not.toContain('日本');
  });

  test('copiar, cortar y pegar texto', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit no permite leer el portapapeles en las pruebas');
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write'])
      .catch(() => {});
    await startTyping(page);
    await page.keyboard.type('hola mundo');
    await page.keyboard.press('Shift+Home');
    await page.keyboard.press('ControlOrMeta+x');
    await expect.poll(() => characters(page)).toBe('');
    await page.keyboard.type('¡');
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => characters(page)).toBe('¡hola mundo');
    // Las capas no se copiaron: sigue habiendo un solo texto.
    await expect(layer(page, 'Texto 2')).toHaveCount(0);
  });

  test('doble clic para editar, elegir una palabra y darle estilo', async ({ page }) => {
    await startTyping(page);
    await page.keyboard.type('Hola mundo');
    await page.keyboard.press('Escape');
    await canvas(page).click({ position: { x: 600, y: 500 } });

    // Doble clic sobre el texto: editarlo con el cursor ahí.
    await canvas(page).dblclick({ position: { x: 160, y: 160 } });
    await expect(editor(page)).toBeFocused();
    // Ctrl/⌘+A elige todo; Ctrl/⌘+B lo pone en negrita.
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+b');
    const style = page.getByRole('button', { name: /Estilo de la fuente/ });
    await expect(style).toContainText('Bold');
    // Solo la primera palabra vuelve a Regular desde el panel.
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ControlOrMeta+ArrowRight');
    await style.click();
    await page.getByRole('option', { name: 'Regular', exact: true }).click();
    await editor(page).focus();
    await page.keyboard.press('ControlOrMeta+a');
    await expect(style).toContainText('Mixto');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
  });

  test('Enter con un texto elegido lo edita con todo seleccionado', async ({ page }) => {
    await startTyping(page);
    await page.keyboard.type('reemplazame');
    await page.keyboard.press('Escape');
    await canvas(page).focus();
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type('listo');
    await expect.poll(() => characters(page)).toBe('listo');
  });
});
