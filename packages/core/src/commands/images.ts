import type { Paint } from '@oblicua-canvas/format';
import { applyToPoint, invert, type Matrix, type Vec2 } from '../geometry/matrix';
import type { NodeId } from '../model/patch';
import { defineCommand } from '../session/command';

/**
 * Figma achica al colocarlas las imágenes de más de 4096 px de lado (conservando la
 * proporción): el asset se guarda entero, solo cambia el tamaño del rectángulo.
 */
export const MAX_PLACED_IMAGE = 4096;
/** Espacio entre imágenes colocadas juntas, de izquierda a derecha. */
const PLACE_GAP = 20;

export interface PlacedImage {
  /** SHA-256 de los bytes (la clave del asset). */
  readonly asset: string;
  readonly width: number;
  readonly height: number;
  /** Nombre de la capa (el del archivo, sin extensión). */
  readonly name: string;
}

export interface PlaceImagesArgs {
  readonly images: readonly PlacedImage[];
  /** Por defecto, la página actual. */
  readonly parent?: NodeId;
  /** Centro de la fila de imágenes, en la página (por ejemplo, el de la vista o donde se soltaron). */
  readonly center: Vec2;
}

/** Relleno de imagen que cubre el nodo (\`fill\`, como Figma al colocar una imagen). */
export function imageFill(image: Pick<PlacedImage, 'asset' | 'width' | 'height'>): Paint {
  return {
    type: 'image',
    asset: image.asset,
    imageSize: { width: image.width, height: image.height },
    scaleMode: 'fill',
    transform: [1, 0, 0, 1, 0, 0],
    scale: 1,
    filters: { exposure: 0, contrast: 0, saturation: 0 },
    opacity: 1,
    visible: true,
    blendMode: 'normal',
  };
}

/** Tamaño con el que se coloca una imagen: el natural, achicado si pasa de 4096 px. */
export function placedSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_PLACED_IMAGE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Coloca imágenes como rectángulos de su tamaño con un relleno de imagen, en fila y centradas
 * en \`center\`, y las selecciona (como pegar o soltar imágenes en Figma).
 */
export const placeImages = defineCommand<PlaceImagesArgs, NodeId[]>({
  id: 'images.place',
  run(ctx, args) {
    const { doc, tx } = ctx;
    if (args.images.length === 0) return [];
    const parent = args.parent ?? ctx.currentPage;
    const toParent: Matrix = invert(doc.worldTransform(parent)) ?? [1, 0, 0, 1, 0, 0];
    const sizes = args.images.map((image) => placedSize(image.width, image.height));
    const total = sizes.reduce((sum, size) => sum + size.width, 0) + PLACE_GAP * (sizes.length - 1);
    const tallest = Math.max(...sizes.map((size) => size.height));
    let x = Math.round(args.center.x - total / 2);
    const created: NodeId[] = [];
    args.images.forEach((image, i) => {
      const size = sizes[i] ?? { width: image.width, height: image.height };
      const corner = applyToPoint(toParent, {
        x,
        y: Math.round(args.center.y - tallest / 2 + (tallest - size.height) / 2),
      });
      created.push(
        tx.create(
          'rectangle',
          {
            name: image.name,
            transform: [1, 0, 0, 1, corner.x, corner.y],
            size,
            fills: [imageFill(image)],
          },
          parent,
        ),
      );
      x += size.width + PLACE_GAP;
    });
    ctx.select(created);
    return created;
  },
});
