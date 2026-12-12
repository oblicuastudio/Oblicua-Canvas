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
import { KEY, store } from './code-fixture';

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

describe('hipervínculos en el texto (formato 1.11)', () => {
  it('un tramo con vínculo sale como enlace en HTML y en React', () => {
    const doc = store();
    const tree = buildUi(doc, 'card');
    const title = tree.root.children[1];
    if (!title?.text) throw new Error('Sin texto');
    const linked = {
      ...tree,
      root: {
        ...tree.root,
        children: [
          {
            ...title,
            text: [
              { text: 'Ver ', styles: [] },
              { text: 'más', styles: [], link: 'oblicua.app/zapatillas' },
              { text: ' peligro', styles: [], link: 'javascript:alert(1)' },
            ],
          },
        ],
      },
    };
    const html = exportHtml(linked).find((file) => file.name.endsWith('.html'))?.content ?? '';
    expect(html).toContain('<a href="https://oblicua.app/zapatillas">más</a>');
    expect(html).toContain('<a href="#"> peligro</a>');
    const react = exportReact(linked).find((file) => file.name.endsWith('.tsx'))?.content ?? '';
    expect(react).toContain('<a href={"https://oblicua.app/zapatillas"}>{"más"}</a>');
  });
});
