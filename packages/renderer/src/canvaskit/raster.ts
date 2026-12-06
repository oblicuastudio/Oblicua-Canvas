import { multiply, scaling, translation } from '@oblik/core';
import type { CanvasKit } from 'canvaskit-wasm';
import type { RasterImage, RasterRequest } from '../renderer';
import type { Scene } from '../scene/scene';
import { toSkColor } from './convert';
import type { SceneDrawer } from './drawer';

/** Lado máximo de una rasterización, para no agotar la memoria del WASM. */
export const MAX_RASTER_SIZE = 16_384;

/**
 * Rasteriza parte de una página por CPU. Es determinista (el mismo WASM en todos los
 * sistemas), por eso lo usan los snapshots de render; también servirá a la exportación (H9).
 */
export function rasterizePage(
  ck: CanvasKit,
  scene: Scene,
  drawer: SceneDrawer,
  request: RasterRequest,
): RasterImage {
  const scale = request.scale ?? 1;
  const width = Math.max(1, Math.min(MAX_RASTER_SIZE, Math.ceil(request.rect.width * scale)));
  const height = Math.max(1, Math.min(MAX_RASTER_SIZE, Math.ceil(request.rect.height * scale)));
  const surface = ck.MakeSurface(width, height);
  if (!surface) throw new Error(`No se pudo crear una superficie de ${width} × ${height}`);
  try {
    const canvas = surface.getCanvas();
    const page = scene.page(request.page);
    canvas.clear(
      page && request.background !== false ? toSkColor(ck, page.background) : ck.TRANSPARENT,
    );
    const matrix = multiply(scaling(scale), translation(-request.rect.x, -request.rect.y));
    drawer.drawPage(canvas, request.page, matrix, request.rect);
    surface.flush();
    const image = surface.makeImageSnapshot();
    const pixels = image.readPixels(0, 0, {
      width,
      height,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul,
      colorSpace: ck.ColorSpace.SRGB,
    });
    image.delete();
    if (!pixels) throw new Error('No se pudieron leer los píxeles de la superficie');
    return { width, height, pixels: new Uint8Array(pixels) };
  } finally {
    surface.delete();
  }
}

/** Codifica una imagen rasterizada como PNG. */
export function encodePng(ck: CanvasKit, image: RasterImage): Uint8Array {
  const skImage = ck.MakeImage(
    {
      width: image.width,
      height: image.height,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul,
      colorSpace: ck.ColorSpace.SRGB,
    },
    image.pixels,
    image.width * 4,
  );
  if (!skImage) throw new Error('No se pudo armar la imagen para codificarla');
  try {
    const bytes = skImage.encodeToBytes(ck.ImageFormat.PNG);
    if (!bytes) throw new Error('No se pudo codificar el PNG');
    return bytes;
  } finally {
    skImage.delete();
  }
}

/** Decodifica un PNG (o cualquier formato que entienda Skia) a RGBA sin premultiplicar. */
export function decodeImage(ck: CanvasKit, bytes: Uint8Array): RasterImage {
  const image = ck.MakeImageFromEncoded(bytes);
  if (!image) throw new Error('No se pudo decodificar la imagen');
  try {
    const width = image.width();
    const height = image.height();
    const pixels = image.readPixels(0, 0, {
      width,
      height,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul,
      colorSpace: ck.ColorSpace.SRGB,
    });
    if (!pixels) throw new Error('No se pudieron leer los píxeles de la imagen');
    return { width, height, pixels: new Uint8Array(pixels) };
  } finally {
    image.delete();
  }
}
