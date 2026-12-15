import { expect, type Page, test } from '@playwright/test';
import { canvas, createWith, expectPixel, layer, openEditor, pixel } from './helpers';

/**
 * Imágenes y efectos (H11): soltar una imagen la coloca a su tamaño con un relleno de
 * imagen, sigue ahí al recargar (los bytes quedan en el dispositivo) y el panel edita los
 * efectos.
 */

/** Suelta sobre el lienzo un PNG de 40 × 40 del color dado, en el punto (x, y) del lienzo. */
async function dropImage(page: Page, x: number, y: number, name: string): Promise<void> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('El lienzo no está en pantalla');
  await page.evaluate(
    async ({ clientX, clientY, name }) => {
      const surface = document.createElement('canvas');
      surface.width = 40;
      surface.height = 40;
      const context = surface.getContext('2d');
      if (!context) throw new Error('Sin contexto 2D');
      context.fillStyle = 'rgb(230, 30, 70)';
      context.fillRect(0, 0, 40, 40);
      const blob = await new Promise<Blob | null>((resolve) =>
        surface.toBlob(resolve, 'image/png'),
      );
      if (!blob) throw new Error('Sin PNG');
      const data = new DataTransfer();
      data.items.add(new File([blob], name, { type: 'image/png' }));
      const target = document.querySelector('main.editor__canvas') ?? document.body;
      target.dispatchEvent(
        new DragEvent('drop', {
          dataTransfer: data,
          clientX,
          clientY,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { clientX: box.x + x, clientY: box.y + y, name },
  );
}

test.describe('imágenes', () => {
  test('soltar una imagen la coloca donde se soltó y sigue al recargar', async ({ page }) => {
    await openEditor(page);
    await dropImage(page, 300, 250, 'foto roja.png');
    await expect(layer(page, 'foto roja')).toHaveAttribute('aria-selected', 'true');
    await expectPixel(page, 300, 250, [230, 30, 70]);
    await expect(page.getByRole('button', { name: /^Imagen, editar Relleno 1/ })).toBeVisible();
    // El tamaño es el natural de la imagen.
    await expect(page.getByRole('textbox', { name: 'Ancho', exact: true })).toHaveValue('40');

    await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
    await page.reload();
    await expect(canvas(page)).toHaveAttribute('data-ready', '');
    // Al abrir, la vista encuadra el contenido en la parte libre: debajo de los modos y encima
    // de la barra de herramientas (ADR 0075).
    const box = await canvas(page).boundingBox();
    const modes = await page.locator('.topbar__modes').boundingBox();
    const dock = await page.locator('.tool-dock').boundingBox();
    if (!box || !modes || !dock) throw new Error('El lienzo no está en pantalla');
    const top = Math.max(0, modes.y + modes.height + 8 - box.y);
    const bottom = Math.min(box.height, dock.y - 8 - box.y);
    await expectPixel(
      page,
      Math.round(box.width / 2),
      Math.round((top + bottom) / 2),
      [230, 30, 70],
    );
  });

  test('el modo y los ajustes de la imagen se editan en el panel', async ({ page }) => {
    await openEditor(page);
    await dropImage(page, 300, 250, 'ajustes.png');
    await expect(layer(page, 'ajustes')).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: /^Imagen, editar Relleno 1/ }).click();
    await expect(page.getByRole('radiogroup', { name: 'Modo de la imagen' })).toBeVisible();
    await page.getByRole('radio', { name: 'Ajustar' }).click();
    await expect(page.getByRole('radio', { name: 'Ajustar' })).toBeChecked();
    const saturation = page.getByRole('textbox', { name: 'Saturación', exact: true });
    await saturation.fill('-100');
    await saturation.press('Enter');
    // Sin saturación, el rojo queda gris.
    await expect
      .poll(async () => {
        const [r, g, b] = await pixel(page, 300, 250);
        return Math.max(r, g, b) - Math.min(r, g, b);
      })
      .toBeLessThan(12);
  });
});

test.describe('efectos', () => {
  test('agregar, cambiar de tipo, ocultar y quitar un efecto', async ({ page }) => {
    await openEditor(page);
    await createWith(page, 'r', 200, 200);
    await expect(layer(page, 'Rectángulo 1')).toHaveAttribute('aria-selected', 'true');
    const effects = page.getByRole('region', { name: 'Efectos' });
    await effects.getByRole('button', { name: 'Agregar un efecto' }).click();
    const kind = effects.getByRole('button', { name: /Tipo de Efecto 1/ });
    await expect(kind).toContainText('Sombra exterior');

    await effects.getByRole('button', { name: 'Editar Efecto 1' }).click();
    const blur = page.getByRole('textbox', { name: 'Desenfoque', exact: true });
    await expect(blur).toHaveValue('4');
    await blur.fill('12');
    await blur.press('Enter');
    await page.keyboard.press('Escape');

    await kind.click();
    await page.getByRole('option', { name: 'Desenfoque de capa' }).click();
    await expect(kind).toContainText('Desenfoque de capa');

    await effects.getByRole('button', { name: 'Ocultar Efecto 1' }).click();
    await expect(effects.getByRole('button', { name: 'Mostrar Efecto 1' })).toBeVisible();
    await effects.getByRole('button', { name: 'Quitar Efecto 1' }).click();
    await expect(effects.getByRole('button', { name: /Tipo de Efecto 1/ })).toHaveCount(0);
  });
});
