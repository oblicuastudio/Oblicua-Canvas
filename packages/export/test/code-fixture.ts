import { DocumentStore } from '@oblicua-canvas/core';
import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';

/** Documento de prueba de la exportación de código (H23 y H24): un poco de todo. */
const white = { r: 1, g: 1, b: 1, a: 1 };
const dark = { r: 0.1, g: 0.1, b: 0.1, a: 1 };
export const KEY = 'a'.repeat(64);

export function store(): DocumentStore {
  const file = OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    document: {
      id: 'doc',
      type: 'document',
      name: 'Doc',
      children: [
        {
          id: 'page',
          type: 'page',
          name: 'Página',
          children: [
            {
              id: 'set',
              type: 'componentSet',
              name: 'Botón',
              size: { width: 200, height: 100 },
              transform: [1, 0, 0, 1, 600, 0],
              codeBindings: { package: '@acme/ui', export: 'Button', props: { Estilo: 'variant' } },
              propertyDefinitions: {
                'Etiqueta#1': { type: 'text', defaultValue: 'Botón' },
                Deshabilitado: { type: 'boolean', defaultValue: false },
              },
              children: [
                {
                  id: 'primario',
                  type: 'component',
                  name: 'Estilo=Primario',
                  size: { width: 120, height: 40 },
                },
              ],
            },
            {
              id: 'card',
              type: 'frame',
              name: 'Tarjeta de producto',
              size: { width: 320, height: 400 },
              fills: [{ type: 'solid', color: white }],
              layout: {
                mode: 'vertical',
                gap: 16,
                padding: { top: 24, right: 24, bottom: 24, left: 24 },
              },
              children: [
                {
                  id: 'photo',
                  type: 'rectangle',
                  name: 'Foto',
                  size: { width: 272, height: 160 },
                  fills: [{ type: 'image', asset: KEY, imageSize: { width: 800, height: 600 } }],
                },
                {
                  id: 'title',
                  type: 'text',
                  name: 'Título',
                  size: { width: 272, height: 28 },
                  characters: 'Zapatilla <Pro> "rápida"\n{nueva}',
                  fills: [{ type: 'solid', color: dark }],
                  style: { fontFamily: 'Manrope', fontSize: 20 },
                  styleRuns: [{ start: 10, end: 15, style: { fontWeight: 800 } }],
                },
                {
                  id: 'stars',
                  type: 'star',
                  name: 'Estrella',
                  size: { width: 24, height: 24 },
                  fills: [{ type: 'solid', color: { r: 1, g: 0.8, b: 0, a: 1 } }],
                },
                {
                  id: 'badge',
                  type: 'group',
                  name: 'Insignia',
                  transform: [1, 0, 0, 1, 200, 20],
                  layoutChild: { absolute: true },
                  children: [
                    {
                      id: 'b1',
                      type: 'ellipse',
                      name: 'Círculo',
                      size: { width: 40, height: 40 },
                      transform: [1, 0, 0, 1, 10, 10],
                      fills: [{ type: 'solid', color: dark }],
                    },
                  ],
                },
                {
                  id: 'buy',
                  type: 'instance',
                  name: 'Comprar',
                  componentId: 'primario',
                  size: { width: 120, height: 40 },
                  propertyValues: { 'Etiqueta#1': 'Comprar' },
                },
                {
                  id: 'hidden',
                  type: 'rectangle',
                  name: 'Oculto',
                  visible: false,
                  size: { width: 10, height: 10 },
                },
              ],
            },
          ],
        },
      ],
    },
  });
  return DocumentStore.fromFile(file);
}
