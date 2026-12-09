import { placeImages, Session, sequentialIds } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { readOblicuaAny } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { documentBytes, importAssets } from '../files/files';
import { convertEffect, defaultEffect } from '../panels/properties/EffectsSection';
import { convertPaint, paintColor, toImagePaint } from '../panels/properties/values';
import {
  assetStore,
  fromBase64,
  imageKeysOf,
  imageKeysOfFile,
  mimeOfExtension,
  sha256Hex,
  sniffImageType,
  toBase64,
} from './assets';

const KEY = 'e'.repeat(64);

describe('assets', () => {
  it('reconoce el tipo de imagen por sus primeros bytes', () => {
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe('image/png');
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39]))).toBe('image/gif');
    expect(sniffImageType(new Uint8Array([1, 2, 3]))).toBeUndefined();
    expect(mimeOfExtension('.JPEG')).toBe('image/jpeg');
    expect(mimeOfExtension('webp')).toBe('image/webp');
  });

  it('base64 de ida y vuelta, también con bytes grandes', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });

  it('la clave es el SHA-256 en hexadecimal', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('encuentra las imágenes que usa un documento y su archivo', () => {
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('i') });
    expect(imageKeysOf(session.doc).size).toBe(0);
    const [id] = session.execute(placeImages, {
      images: [{ asset: KEY, width: 10, height: 10, name: 'foto' }],
      center: { x: 0, y: 0 },
    });
    expect([...imageKeysOf(session.doc)]).toEqual([KEY]);
    expect([...imageKeysOf(session.doc, id ? [id] : [])]).toEqual([KEY]);
    expect([...imageKeysOfFile(session.toFile('prueba'))]).toEqual([KEY]);
  });
});

describe('panel: imágenes y efectos', () => {
  const solid = {
    type: 'solid' as const,
    color: { r: 1, g: 0, b: 0, a: 1 },
    opacity: 0.5,
    visible: true,
    blendMode: 'normal' as const,
  };

  it('pasar a imagen conserva opacidad y fusión; de imagen a color, un gris', () => {
    const image = toImagePaint(solid, { asset: KEY, width: 30, height: 20 });
    expect(image).toMatchObject({
      type: 'image',
      asset: KEY,
      imageSize: { width: 30, height: 20 },
      scaleMode: 'fill',
      opacity: 0.5,
    });
    // Cambiar la imagen conserva el modo y los ajustes.
    const cropped = { ...image, scaleMode: 'crop' } as typeof image;
    expect(toImagePaint(cropped, { asset: KEY, width: 5, height: 5 })).toMatchObject({
      scaleMode: 'crop',
      imageSize: { width: 5, height: 5 },
    });
    expect(convertPaint(image, 'solid')).toMatchObject({ type: 'solid', opacity: 0.5 });
    expect(paintColor(image).a).toBe(1);
    expect(convertPaint(solid, 'image')).toBe(solid);
    expect(convertPaint(image, 'linear-gradient')).toMatchObject({ type: 'linear-gradient' });
  });

  it('efectos: el de "+" es una sombra como la de Figma; cambiar de tipo conserva lo posible', () => {
    const shadow = defaultEffect();
    expect(shadow).toMatchObject({ type: 'drop-shadow', radius: 4, offset: { x: 0, y: 4 } });
    const inner = convertEffect({ ...shadow, radius: 9 }, 'inner-shadow');
    expect(inner).toMatchObject({ type: 'inner-shadow', radius: 9, offset: { x: 0, y: 4 } });
    const blur = convertEffect(inner, 'layer-blur');
    expect(blur).toEqual({ type: 'layer-blur', radius: 9, visible: true });
    expect(convertEffect(blur, 'drop-shadow')).toMatchObject({ type: 'drop-shadow', radius: 9 });
  });
});

describe('guardar y abrir con imágenes', () => {
  it('el .ocanvas lleva los bytes en assets/ y el JSON en base64; al abrir vuelven al almacén', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const key = await assetStore.put(bytes, 'image/png');
    const session = Session.fromFile(exampleFile(), { idGenerator: sequentialIds('g') });
    session.execute(placeImages, {
      images: [{ asset: key, width: 2, height: 2, name: 'foto' }],
      center: { x: 0, y: 0 },
    });
    const file = session.toFile('prueba');

    const zip = readOblicuaAny(await documentBytes(file, 'a.ocanvas'));
    if (!zip.ok) throw new Error('el .ocanvas no se pudo leer');
    expect([...(zip.assets?.keys() ?? [])]).toEqual([`assets/${key}.png`]);
    expect(zip.assets?.get(`assets/${key}.png`)).toEqual(bytes);

    const json = readOblicuaAny(await documentBytes(file, 'a.ocanvas.json'));
    if (!json.ok) throw new Error('el JSON no se pudo leer');
    expect(json.file.assets?.[key]).toEqual({ mime: 'image/png', data: toBase64(bytes) });
    // Al abrirlo, los assets se separan del documento.
    expect((await importAssets(json.file, undefined)).assets).toBeUndefined();
  });
});
