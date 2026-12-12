import { Session } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { loadRenderEngine } from '../canvas/engine';

/**
 * Vista previa de una página de una versión: se arma una sesión de solo lectura con el archivo de
 * ese momento y se dibuja con el mismo motor del lienzo, después de cargar sus fuentes e imágenes.
 */
export async function renderVersionPage(
  file: OblicuaFile,
  pageId: string,
  maxSide = 1400,
): Promise<string | undefined> {
  const engine = await loadRenderEngine();
  const session = Session.fromFile(file);
  const { module, ck, text, images, pathOps, fonts } = engine;
  await Promise.all([
    fonts.ensureDocument(session.doc).catch(() => undefined),
    images.ensureDocument(session.doc).catch(() => undefined),
  ]);
  const scene = module.Scene.fromDocument(session.doc, { text, pathOps });
  const renderer = new module.CanvasKitRenderer(ck, scene, {
    text,
    images: images.library,
    forceCpu: true,
    pictureCache: false,
  });
  try {
    const content = scene.visibleBounds(pageId);
    if (!content || content.width <= 0 || content.height <= 0) return undefined;
    const margin = Math.max(content.width, content.height) * 0.03;
    const rect = {
      x: content.x - margin,
      y: content.y - margin,
      width: content.width + margin * 2,
      height: content.height + margin * 2,
    };
    const scale = Math.min(2, maxSide / Math.max(rect.width, rect.height));
    const image = renderer.rasterize({ page: pageId, rect, scale });
    const png = module.encodePng(ck, image);
    return URL.createObjectURL(new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
  } finally {
    renderer.dispose();
    session.dispose();
  }
}
