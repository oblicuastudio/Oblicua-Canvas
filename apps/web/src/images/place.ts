import { msg } from '@lingui/core/macro';
import { type PlacedImage, placeImages, type Session, type Vec2 } from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import { loadRenderEngine } from '../canvas/engine';
import { pasteParent } from '../clipboard';
import { notifyFile } from '../files/files';

/** ¿Es un archivo de imagen que se puede colocar? (los SVG se pegan como vectores). */
export function isPlaceableImage(file: Blob): boolean {
  return file.type.startsWith('image/') && file.type !== 'image/svg+xml';
}

/**
 * Guarda y coloca imágenes (pegadas, soltadas o elegidas) como rectángulos con relleno de
 * imagen, centradas en `center`. Devuelve cuántas se colocaron.
 */
export async function placeImageFiles(
  session: Session,
  files: readonly (Blob & { name?: string })[],
  center: Vec2,
): Promise<number> {
  const engine = await loadRenderEngine();
  const placed: PlacedImage[] = [];
  for (const file of files) {
    const image = await engine.images.importImage(file);
    if (image) placed.push({ ...image, name: image.name || i18n._(msg`Imagen`) });
  }
  if (placed.length < files.length) {
    notifyFile('error', i18n._(msg`Algunas imágenes no se pudieron abrir`));
  }
  if (placed.length === 0) return 0;
  session.execute(placeImages, { images: placed, parent: pasteParent(session), center });
  return placed.length;
}

/** Abre el selector de archivos para colocar imágenes (Ctrl/⌘+Mayús+K, como Figma). */
export function pickImages(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/avif';
    input.multiple = true;
    input.style.display = 'none';
    document.body.append(input);
    input.addEventListener('change', () => {
      resolve([...(input.files ?? [])]);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      resolve([]);
      input.remove();
    });
    input.click();
  });
}
