import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import {
  canvas,
  collectErrors,
  dragOnCanvas,
  fromMainMenu,
  layer,
  openEditor,
  pixel,
} from './helpers';

/** Crea una forma solo con el teclado: herramienta y Enter en el centro de la vista. */
async function createByKeyboard(page: Page, shortcut: string): Promise<void> {
  await canvas(page).focus();
  await page.keyboard.press(shortcut);
  await page.keyboard.press('Enter');
}

const tree = (page: Page) => page.getByRole('treegrid', { name: 'Capas de la página' });
const field = (page: Page, name: string) =>
  page
    .getByRole('complementary', { name: 'Propiedades' })
    .getByRole('textbox', { name, exact: true });

test.describe('paneles con el teclado', () => {
  let errors: ReturnType<typeof collectErrors>;

  test.beforeEach(async ({ page }) => {
    errors = collectErrors(page);
    await openEditor(page);
  });

  test.afterEach(() => {
    errors.check();
  });

  test('páginas: agregar, cambiar y renombrar', async ({ page }) => {
    const pages = page.getByRole('listbox', { name: 'Páginas' });
    await page.getByRole('button', { name: 'Agregar página' }).focus();
    await page.keyboard.press('Enter');
    await expect(pages.getByRole('option')).toHaveCount(2);
    await expect(pages.getByRole('option', { name: 'Página 2' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await pages.getByRole('option', { name: 'Página 2' }).focus();
    await page.keyboard.press('ArrowUp');
    await expect(pages.getByRole('option', { name: 'Página 1' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('F2');
    const name = page.getByRole('textbox', { name: 'Nombre de la página' });
    await expect(name).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Portada');
    await page.keyboard.press('Enter');
    await expect(pages.getByRole('option', { name: 'Portada' })).toBeVisible();
  });

  test('capas: navegar, ocultar, reordenar y renombrar', async ({ page }) => {
    await createByKeyboard(page, 'r');
    await createByKeyboard(page, 'o');
    await expect(layer(page, 'Elipse 1')).toHaveAttribute('aria-selected', 'true');

    // Al árbol: la fila elegida es la que recibe el foco.
    await layer(page, 'Elipse 1').focus();
    await page.keyboard.press('ArrowDown');
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('ControlOrMeta+Shift+h');
    await expect(layer(page, 'Rectángulo 1').locator('.layer-row')).toHaveAttribute(
      'data-hidden',
      '',
    );
    await page.keyboard.press('ControlOrMeta+Shift+h');
    await expect(layer(page, 'Rectángulo 1').locator('.layer-row')).not.toHaveAttribute(
      'data-hidden',
    );

    // Traer adelante: el rectángulo pasa a ser la primera fila.
    await page.keyboard.press('ControlOrMeta+]');
    await expect(tree(page).getByRole('row').first()).toHaveAccessibleName('Rectángulo 1');

    await page.keyboard.press('F2');
    const name = page.getByRole('textbox', { name: 'Nombre de la capa' });
    await expect(name).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Fondo');
    await page.keyboard.press('Enter');
    await expect(layer(page, 'Fondo')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(layer(page, 'Rectángulo 1')).toBeVisible();
  });

  test('propiedades: tamaño, opacidad y color, y deshacer', async ({ page }) => {
    await createByKeyboard(page, 'r');
    const width = field(page, 'Ancho');
    await expect(width).toHaveValue('100');
    await width.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('150');
    await page.keyboard.press('Enter');
    await expect(width).toHaveValue('150');

    const opacity = field(page, 'Opacidad de la capa');
    await opacity.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('40');
    await page.keyboard.press('Tab');
    await expect(opacity).toHaveValue('40');

    // Color del relleno: el botón abre el editor, el campo HEX lo cambia.
    await page.getByRole('button', { name: 'Editar Relleno 1' }).focus();
    await page.keyboard.press('Enter');
    const hex = page.getByRole('textbox', { name: 'Color en hexadecimal' });
    await hex.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('#3D6BFF');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Editar Relleno 1' })).toContainText('#3D6BFF');

    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByRole('button', { name: 'Editar Relleno 1' })).toContainText('#D9D9D9');
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(width).toHaveValue('100');
  });

  test('alinear con Alt y una letra', async ({ page }) => {
    await canvas(page).focus();
    await page.keyboard.press('r');
    await dragOnCanvas(page, [60, 60], [160, 160]);
    await page.keyboard.press('o');
    await dragOnCanvas(page, [300, 200], [340, 260]);
    await canvas(page).focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Alt+a');
    // Ahora las dos empiezan en x = 60: al elegir la elipse, su X es 60.
    await layer(page, 'Elipse 1').click();
    await expect(field(page, 'Posición X')).toHaveValue('60');
    await expect(field(page, 'Posición Y')).toHaveValue('200');
  });
});

test.describe('reglas y guías', () => {
  test('crear una guía desde la regla y borrarla devolviéndola', async ({ page }) => {
    const errors = collectErrors(page);
    await openEditor(page);
    await canvas(page).focus();
    await page.keyboard.press('Shift+r');
    const ruler = page.getByRole('img', { name: 'Regla vertical' });
    await expect(ruler).toBeVisible();
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('El lienzo no está en pantalla');

    // De la regla de la izquierda sale una guía vertical.
    await page.mouse.move(box.x + 10, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + 200, { steps: 6 });
    await page.mouse.up();
    const isGuide = async () => {
      const [r, g, b] = await pixel(page, 150, 300);
      return r < 80 && g > 150 && b > 200;
    };
    await expect.poll(isGuide).toBe(true);

    // Arrastrada de vuelta a la regla, se borra.
    await page.mouse.move(box.x + 150, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 8, box.y + 300, { steps: 6 });
    await page.mouse.up();
    await expect.poll(isGuide).toBe(false);
    errors.check();
  });
});

test.describe('accesibilidad', () => {
  test('axe no encuentra violaciones graves en el editor', async ({ page, browserName }) => {
    // Firefox (el navegador, no el editor) se cuelga cuando axe calcula los nombres
    // accesibles de la barra superior (reglas button-name y label-content-name-mismatch).
    // axe analiza el DOM igual en todos los motores: alcanza con Chromium y WebKit.
    test.skip(browserName === 'firefox', 'Firefox se cuelga con axe en la barra superior');
    await openEditor(page);
    await createByKeyboard(page, 'r');
    await page.keyboard.press('Shift+r');
    // Los <canvas> se excluyen: su contenido no es accesible por definición (el lienzo está
    // oculto a los lectores y las reglas tienen nombre propio) y analizar sus píxeles hace
    // colgar a Firefox.
    const results = await new AxeBuilder({ page }).exclude('canvas').analyze();
    const serious = results.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    expect(
      serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([]);
  });

  test('axe tampoco en el diálogo de atajos ni en el editor de color', async ({ page }) => {
    await openEditor(page);
    await createByKeyboard(page, 'r');
    await page.getByRole('button', { name: 'Editar Relleno 1' }).click();
    await expect(page.getByRole('textbox', { name: 'Color en hexadecimal' })).toBeVisible();
    const color = await new AxeBuilder({ page }).include('.paint-popover').analyze();
    await page.keyboard.press('Escape');
    await fromMainMenu(page, /^Atajos de teclado/);
    const dialog = await new AxeBuilder({ page }).include('.shortcuts__modal').analyze();
    const serious = [...color.violations, ...dialog.violations].filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    expect(serious.map((v) => v.id)).toEqual([]);
  });
});
