import { DocumentStore } from '@oblicua-canvas/core';
import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { cssColor, cssText, cssVariableName, nodeCss, tokensCss } from '../src/css';

const red = { r: 1, g: 0, b: 0, a: 1 };
const blue = { r: 0, g: 0, b: 1, a: 1 };

function store(): DocumentStore {
  const file = OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    document: {
      id: 'doc',
      type: 'document',
      name: 'Doc',
      variableCollections: [
        {
          id: 'tema',
          name: 'Tema',
          modes: [
            { id: 'claro', name: 'Claro' },
            { id: 'oscuro', name: 'Oscuro' },
          ],
          defaultModeId: 'claro',
        },
      ],
      variables: [
        {
          id: 'primario',
          name: 'Color/Primario',
          collectionId: 'tema',
          type: 'color',
          valuesByMode: { claro: red, oscuro: blue },
        },
        {
          id: 'marca',
          name: 'Marca',
          collectionId: 'tema',
          type: 'color',
          valuesByMode: { claro: { alias: 'primario' }, oscuro: { alias: 'primario' } },
        },
        {
          id: 'radio',
          name: 'Radio M',
          collectionId: 'tema',
          type: 'number',
          valuesByMode: { claro: 8, oscuro: 8 },
        },
      ],
      children: [
        {
          id: 'page',
          type: 'page',
          name: 'Página',
          children: [
            {
              id: 'card',
              type: 'frame',
              name: 'Tarjeta',
              size: { width: 320, height: 200 },
              transform: [1, 0, 0, 1, 40, 60],
              fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1, a: 1 } }],
              cornerRadius: 8,
              boundVariables: { cornerRadius: 'radio' },
              variableModes: { tema: 'oscuro' },
              layout: {
                mode: 'vertical',
                gap: 12,
                padding: { top: 16, right: 24, bottom: 16, left: 24 },
                counterAlign: 'center',
              },
              effects: [{ type: 'drop-shadow', offset: { x: 0, y: 4 }, radius: 12 }],
              children: [
                {
                  id: 'title',
                  type: 'text',
                  name: 'Título',
                  size: { width: 200, height: 24 },
                  characters: 'Hola',
                  fills: [{ type: 'solid', color: red }],
                  boundVariables: { 'fills/0': 'marca' },
                  style: {
                    fontFamily: 'Manrope',
                    fontWeight: 700,
                    fontSize: 20,
                    lineHeight: { unit: 'percent', value: 120 },
                    letterSpacing: { unit: 'percent', value: 2 },
                    textAlign: 'center',
                    textCase: 'upper',
                  },
                  layoutChild: { horizontal: 'fill', vertical: 'hug' },
                },
                {
                  id: 'badge',
                  type: 'rectangle',
                  name: 'Insignia',
                  size: { width: 40, height: 20 },
                  transform: [1, 0, 0, 1, 260, 10],
                  fills: [
                    {
                      type: 'linear-gradient',
                      stops: [
                        { position: 0, color: red },
                        { position: 1, color: blue },
                      ],
                      transform: [0, 1, -1, 0, 1, 0],
                    },
                  ],
                  strokes: [{ type: 'solid', color: blue, opacity: 0.5 }],
                  strokeWeight: 2,
                  strokeAlign: 'inside',
                  opacity: 0.8,
                  layoutChild: { absolute: true },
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

const css = (id: string) => {
  const result = nodeCss(store(), id);
  return {
    ...result,
    map: Object.fromEntries(result.declarations.map((d) => [d.property, d.value])),
  };
};

describe('CSS de una capa', () => {
  it('colores, números y nombres de variables', () => {
    expect(cssColor(red)).toBe('#ff0000');
    expect(cssColor({ r: 0, g: 0, b: 1, a: 0.5 })).toBe('rgba(0, 0, 255, 0.5)');
    expect(cssColor(red, 0.25)).toBe('rgba(255, 0, 0, 0.25)');
    expect(cssVariableName('Color/Primario')).toBe('--color-primario');
    expect(cssVariableName('Espaciado M · Ñandú')).toBe('--espaciado-m-nandu');
  });

  it('un marco con auto-layout, radio vinculado a una variable y sombra', () => {
    const { map, tokens } = css('card');
    expect(map).toMatchObject({
      width: '320px',
      height: '200px',
      display: 'flex',
      'flex-direction': 'column',
      'align-items': 'center',
      gap: '12px',
      padding: '16px 24px',
      background: '#ffffff',
      'border-radius': 'var(--radio-m, 8px)',
      'box-shadow': '0 4px 12px rgba(0, 0, 0, 0.25)',
      overflow: 'hidden',
    });
    // Una capa de primer nivel no lleva posición: es la raíz del CSS.
    expect(map.position).toBeUndefined();
    expect(tokens).toEqual([{ name: 'Radio M', cssName: '--radio-m', value: '8px' }]);
  });

  it('un texto: tipografía, color vinculado (con alias y el modo del marco) y llenar el ancho', () => {
    const { map, tokens } = css('title');
    expect(map).toMatchObject({
      color: 'var(--marca, #0000ff)',
      'font-family': '"Manrope"',
      'font-size': '20px',
      'font-weight': '700',
      'line-height': '120%',
      'letter-spacing': '0.02em',
      'text-align': 'center',
      'text-transform': 'uppercase',
      height: '24px',
    });
    // Llena el ancho, que en una columna es el eje cruzado: se estira y no lleva ancho fijo.
    expect(map.width).toBeUndefined();
    expect(map['align-self']).toBe('stretch');
    expect(tokens[0]).toMatchObject({ name: 'Marca', value: '#0000ff' });
  });

  it('una capa absoluta: posición, gradiente, borde de adentro y opacidad', () => {
    const { map } = css('badge');
    expect(map).toMatchObject({
      position: 'absolute',
      left: '260px',
      top: '10px',
      background: 'linear-gradient(180deg, #ff0000 0%, #0000ff 100%)',
      border: '2px solid rgba(0, 0, 255, 0.5)',
      opacity: '0.8',
    });
  });

  it('se escribe como texto y como bloque :root', () => {
    const { declarations, tokens } = css('card');
    expect(cssText(declarations.slice(0, 2))).toBe('width: 320px;\nheight: 200px;');
    expect(tokensCss(tokens)).toBe(':root {\n  --radio-m: 8px;\n}');
    expect(tokensCss([])).toBe('');
  });
});
