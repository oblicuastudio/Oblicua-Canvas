import { expect, type Page, test } from '@playwright/test';
import { mainMenu, openEditor } from './helpers';

/**
 * Auditoría de idiomas del cierre de la Fase 1 (H10): con la interfaz en inglés y en
 * portugués, ningún texto visible de los paneles, el menú Archivo y el panel de texto puede
 * quedar en español.
 */
const SPANISH = [
  'Capas',
  'Propiedades',
  'Archivo',
  'Guardar',
  'Abrir',
  'Exportar',
  'Texto',
  'Fuente',
  'Relleno',
  'Transformación',
  'Herramienta',
  'Recientes',
  'Documento nuevo',
  'Interlineado',
];

async function visibleText(page: Page): Promise<string> {
  // innerText (y no textContent): solo lo que se ve.
  // biome-ignore lint/performance/useDomNodeTextContent: interesa el texto visible.
  return page.evaluate(() => document.body.innerText);
}

for (const [locale, expected] of [
  ['English', ['Layers', 'Properties', 'File', 'Text', 'Export']],
  ['Português (Brasil)', ['Camadas', 'Propriedades', 'Arquivo', 'Texto', 'Exportar']],
] as const) {
  test(`la interfaz en ${locale} no deja textos en español`, async ({ page }) => {
    await openEditor(page);
    // El idioma está en el menú del archivo (ADR 0062).
    await mainMenu(page).click();
    await page.getByRole('menuitem', { name: 'Idioma' }).click();
    await page.getByRole('menuitem', { name: locale }).click();
    // El lienzo cambia de nombre con el idioma: se busca por su clase.
    const surface = page.locator('main.editor__canvas');
    await surface.click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('t');
    await surface.click({ position: { x: 150, y: 150 } });
    await page.keyboard.type('Oblicua Canvas');
    await page.keyboard.press('Escape');
    // Con un texto elegido se ven las secciones de texto, relleno y exportar.
    const text = await visibleText(page);
    // "Archivo" ya no se ve en la barra: es un submenú del menú del archivo (se mira abajo).
    for (const word of expected.filter((_, i) => i !== 2)) expect(text).toContain(word);
    const words = new Set(text.split(/[^\p{L}]+/u));
    const leftovers = SPANISH.filter((phrase) =>
      phrase.includes(' ') ? text.includes(phrase) : words.has(phrase),
    )
      // "Texto" y "Exportar" se escriben igual en portugués.
      .filter((phrase) => !(locale !== 'English' && expected.includes(phrase as never)));
    expect(leftovers).toEqual([]);

    // El menú Archivo, también.
    await page.getByRole('button', { name: /^(File menu|Menu do arquivo)/ }).click();
    await page.getByRole('menuitem', { name: expected[2], exact: true }).click();
    // biome-ignore lint/performance/useDomNodeTextContent: interesa el texto visible.
    const menu = await page.getByRole('menu').last().innerText();
    for (const phrase of ['Documento nuevo', 'Guardar como', 'Recientes']) {
      expect(menu).not.toContain(phrase);
    }
  });
}
