import { expect, type Locator, type Page } from '@playwright/test';

export type RGB = [number, number, number];

/** Fondo de página por defecto (#1a1820) y gris de las formas nuevas (#d9d9d9). */
export const BACKGROUND: RGB = [26, 24, 32];
export const SHAPE: RGB = [217, 217, 217];

export function canvas(page: Page): Locator {
  return page.getByRole('main', { name: 'Lienzo' });
}

export async function openEditor(page: Page): Promise<void> {
  await page.goto('/?editor');
  await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
  await expect(canvas(page)).toHaveAttribute('data-ready', '');
}

/**
 * Color de un píxel del lienzo, tomado de una captura de la pantalla (el contenido de un
 * lienzo WebGL no se puede leer después de presentarlo).
 */
export async function pixel(page: Page, x: number, y: number): Promise<RGB> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('El lienzo no está en pantalla');
  const shot = await page.screenshot({ clip: { x: box.x + x, y: box.y + y, width: 1, height: 1 } });
  return page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const surface = document.createElement('canvas');
    surface.width = 1;
    surface.height = 1;
    const context = surface.getContext('2d');
    if (!context) throw new Error('Sin contexto 2D');
    context.drawImage(bitmap, 0, 0);
    const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as RGB;
  }, shot.toString('base64'));
}

/** Espera a que el píxel tenga (aproximadamente) ese color. */
export async function expectPixel(page: Page, x: number, y: number, color: RGB): Promise<void> {
  await expect
    .poll(async () => {
      const actual = await pixel(page, x, y);
      return actual.every((channel, i) => Math.abs(channel - (color[i] as number)) <= 8);
    })
    .toBe(true);
}

/** Crea una forma con su atajo y un clic en el lienzo. */
export async function createWith(
  page: Page,
  shortcut: string,
  x: number,
  y: number,
): Promise<void> {
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(shortcut);
  await canvas(page).click({ position: { x, y } });
}

export const zoom = (page: Page) => page.getByTestId('zoom');

export const layer = (page: Page, name: string) =>
  page
    .getByRole('treegrid', { name: 'Capas de la página' })
    .getByRole('row', { name, exact: true });

/** Arrastra en el lienzo entre dos puntos (relativos al lienzo), en varios pasos. */
export async function dragOnCanvas(
  page: Page,
  from: [number, number],
  to: [number, number],
  modifiers: ('Shift' | 'Alt' | 'ControlOrMeta')[] = [],
): Promise<void> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('El lienzo no está en pantalla');
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 8 });
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
}

/**
 * Aviso de WebKit cuando una observación de tamaño cambia otro tamaño en el mismo cuadro (la
 * barra flotante anima su ancho al cambiar de modo). No es un error: la especificación lo
 * reporta y el navegador lo entrega en el cuadro siguiente.
 */
const BENIGN = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/;

/** Registra los errores de la página; `check()` falla si hubo alguno. */
export function collectErrors(page: Page): { check: () => void } {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    if (!BENIGN.test(error.message)) errors.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return { check: () => expect(errors).toEqual([]) };
}

/** El botón del nombre del archivo, que abre el menú del archivo (ADR 0062). */
export const mainMenu = (page: Page) => page.getByRole('button', { name: /^Menú del archivo/ });

/** Abre un submenú del menú del archivo: Archivo, Plugins o Ver (ADR 0062). */
export async function openMenu(page: Page, name: 'Archivo' | 'Plugins' | 'Ver'): Promise<void> {
  await mainMenu(page).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Elige un elemento del menú del archivo (Acciones rápidas, Atajos de teclado…). */
export async function fromMainMenu(page: Page, name: string | RegExp): Promise<void> {
  await mainMenu(page).click();
  await page.getByRole('menuitem', { name }).click();
}
