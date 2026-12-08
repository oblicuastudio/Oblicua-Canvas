import { DocumentStore } from '@oblik/core';
import { FORMAT_VERSION, OblikFile } from '@oblik/format';
import { unzipSync } from 'fflate';
import { parseAst } from 'rolldown/parseAst';
import { describe, expect, it } from 'vitest';
import {
  buildUi,
  camelIdentifier,
  exportHtml,
  exportReact,
  pascalIdentifier,
  zipCode,
} from '../src/code';

const white = { r: 1, g: 1, b: 1, a: 1 };
const dark = { r: 0.1, g: 0.1, b: 0.1, a: 1 };
const KEY = 'a'.repeat(64);

function store(): DocumentStore {
  const file = OblikFile.parse({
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

describe('nombres de código', () => {
  it('camelCase y PascalCase sin acentos, empezando con letra', () => {
    expect(camelIdentifier('Botón principal', 'capa')).toBe('botonPrincipal');
    expect(camelIdentifier('2 columnas', 'capa')).toBe('capa2Columnas');
    expect(camelIdentifier('  ', 'capa')).toBe('capa');
    expect(pascalIdentifier('tarjeta de producto', 'Diseno')).toBe('TarjetaDeProducto');
  });
});

describe('representación intermedia', () => {
  it('arma el árbol con clases únicas, texto en tramos, SVG, grupos e instancias de código', () => {
    const tree = buildUi(store(), 'card');
    const [photo, title, star, badge, buy, ...rest] = tree.root.children;
    expect(rest).toEqual([]);
    expect(tree.root).toMatchObject({ element: 'div', className: 'tarjetaDeProducto' });
    expect(photo?.styles).toContainEqual({
      property: 'background',
      value: `url("assets/${KEY.slice(0, 16)}.png") center / cover no-repeat`,
    });
    expect(tree.assets).toEqual([{ key: KEY, fileName: `assets/${KEY.slice(0, 16)}.png` }]);
    expect(title?.text?.map((span) => span.text)).toEqual([
      'Zapatilla ',
      '<Pro>',
      ' "rápida"\n{nueva}',
    ]);
    expect(title?.text?.[1]?.styles).toEqual([{ property: 'font-weight', value: '800' }]);
    expect(star?.element).toBe('svg');
    expect(star?.svg?.paths[0]?.fill).toBe('#ffcc00');
    expect(star?.styles.some((d) => d.property === 'background')).toBe(false);
    // El grupo se ubica en su caja y su hijo, respecto de ella.
    expect(badge?.styles).toEqual(
      expect.arrayContaining([
        { property: 'left', value: '210px' },
        { property: 'top', value: '30px' },
        { property: 'width', value: '40px' },
      ]),
    );
    expect(badge?.children[0]?.styles).toEqual(
      expect.arrayContaining([
        { property: 'left', value: '0' },
        { property: 'top', value: '0' },
      ]),
    );
    expect(buy?.component).toEqual({
      name: 'Button',
      package: '@acme/ui',
      props: { variant: 'Primario', etiqueta: 'Comprar', deshabilitado: false },
    });
    // Un hijo absoluto pide un contenedor con posición.
    expect(tree.root.styles).toContainEqual({ property: 'position', value: 'relative' });
  });
});

describe('generadores', () => {
  it('HTML + CSS: marcado escapado y una regla por clase', () => {
    const [html, css] = exportHtml(buildUi(store(), 'card'));
    expect(html?.name).toBe('index.html');
    expect(html?.content).toContain('<div class="tarjetaDeProducto">');
    expect(html?.content).toContain(
      '<p class="titulo">Zapatilla <span class="tituloTramo1">&lt;Pro&gt;</span> &quot;rápida&quot;\n{nueva}</p>',
    );
    expect(html?.content).toContain(
      '<svg class="estrella" viewBox="0 0 24 24" aria-hidden="true">',
    );
    expect(html?.content).toContain('data-component="Button"');
    expect(css?.content).toContain('.tarjetaDeProducto {\n  width: 320px;');
    expect(css?.content).toContain('.tituloTramo1 {\n  font-weight: 800;\n}');
  });

  it('React: un componente que compila, con CSS Modules e imports de los componentes de código', () => {
    const [tsx, css] = exportReact(buildUi(store(), 'card'));
    expect(tsx?.name).toBe('TarjetaDeProducto.tsx');
    expect(css?.name).toBe('TarjetaDeProducto.module.css');
    const code = tsx?.content ?? '';
    expect(code).toContain("import styles from './TarjetaDeProducto.module.css';");
    expect(code).toContain('import { Button } from "@acme/ui";');
    expect(code).toContain('export function TarjetaDeProducto() {');
    expect(code).toContain(
      '<Button className={styles.comprar} variant="Primario" etiqueta="Comprar" deshabilitado={false} />',
    );
    expect(code).toContain('{"Zapatilla "}<span className={styles.tituloTramo1}>{"<Pro>"}</span>');
    // Que la salida sea TSX válido (con el parser de Rolldown, el de Vite).
    expect(() => parseAst(code, { lang: 'tsx' })).not.toThrow();
  });

  it('todo en un .zip, con las imágenes', () => {
    const files = exportHtml(buildUi(store(), 'card'));
    const zip = zipCode(files, [{ name: 'assets/a.png', bytes: new Uint8Array([1, 2, 3]) }]);
    const entries = unzipSync(zip);
    expect(Object.keys(entries).sort()).toEqual(['assets/a.png', 'index.html', 'styles.css']);
    expect(new TextDecoder().decode(entries['index.html'])).toContain('<!doctype html>');
  });
});
