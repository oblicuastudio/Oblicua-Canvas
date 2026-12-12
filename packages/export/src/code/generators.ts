import { zipSync } from 'fflate';
import { type CssDeclaration, cssNumber, tokensCss } from '../css';
import { pascalIdentifier, type UiNode, type UiTree } from './ir';

/**
 * Generadores de código (H23, ADR 0040) sobre la representación intermedia: HTML + CSS y React
 * (TSX + CSS Modules). Son funciones puras: devuelven archivos de texto.
 */

export interface CodeFile {
  readonly name: string;
  readonly content: string;
}

const INDENT = '  ';

function rule(selector: string, declarations: readonly CssDeclaration[]): string {
  if (declarations.length === 0) return '';
  const body = declarations.map(({ property, value }) => `${INDENT}${property}: ${value};`);
  return `${selector} {\n${body.join('\n')}\n}`;
}

/** Todas las reglas del árbol, en orden, con las variables arriba. */
function stylesheet(tree: UiTree): string {
  const rules: string[] = [];
  const root = tokensCss(tree.tokens);
  if (root) rules.push(root);
  const visit = (node: UiNode) => {
    if (node.element === 'component') {
      // El componente de código trae sus estilos: acá solo va su lugar.
      const place = node.styles.filter((d) =>
        ['position', 'left', 'top', 'flex', 'align-self', 'transform'].includes(d.property),
      );
      const css = rule(`.${node.className}`, place);
      if (css) rules.push(css);
      return;
    }
    const css = rule(`.${node.className}`, node.styles);
    if (css) rules.push(css);
    for (const span of node.text ?? []) {
      if (span.className) rules.push(rule(`.${span.className}`, span.styles));
    }
    for (const child of node.children) visit(child);
  };
  visit(tree.root);
  return `${rules.join('\n\n')}\n`;
}

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function svgMarkup(node: UiNode, jsx: boolean, className: string): string {
  const svg = node.svg;
  if (!svg) return '';
  const attr = (html: string, react: string) => (jsx ? react : html);
  const paths = svg.paths.map((path) => {
    const attrs = [`d="${path.d}"`];
    if (path.fill) attrs.push(`fill="${path.fill}"`);
    if (path.fillRule && path.fillRule !== 'nonzero') {
      attrs.push(`${attr('fill-rule', 'fillRule')}="${path.fillRule}"`);
    }
    if (path.stroke) {
      attrs.push(`stroke="${path.stroke}"`);
      attrs.push(`${attr('stroke-width', 'strokeWidth')}="${cssNumber(path.strokeWidth ?? 1)}"`);
    }
    return `<path ${attrs.join(' ')} />`;
  });
  const viewBox = `0 0 ${cssNumber(svg.width)} ${cssNumber(svg.height)}`;
  return `<svg ${className} viewBox="${viewBox}" ${attr('aria-hidden="true"', 'aria-hidden')}>${paths.join('')}</svg>`;
}

// ── HTML + CSS ───────────────────────────────────────────────────────────────

/** Solo direcciones web, de mail o de teléfono (o relativas): lo demás queda en "#". */
export function safeHref(link: string): string {
  const value = link.trim();
  if (/^(https?:|mailto:|tel:)/i.test(value) || /^[/#?]/.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '#';
  return `https://${value}`;
}

function htmlNode(node: UiNode, depth: number): string {
  const pad = INDENT.repeat(depth);
  const cls = `class="${node.className}"`;
  switch (node.element) {
    case 'text': {
      const content = (node.text ?? [])
        .map((span) => {
          const inner = span.className
            ? `<span class="${span.className}">${escapeHtml(span.text)}</span>`
            : escapeHtml(span.text);
          return span.link ? `<a href="${escapeHtml(safeHref(span.link))}">${inner}</a>` : inner;
        })
        .join('');
      return `${pad}<p ${cls}>${content}</p>`;
    }
    case 'svg':
      return `${pad}${svgMarkup(node, false, cls)}`;
    case 'img':
      return `${pad}<img ${cls} src="${node.src ?? ''}" alt="${escapeHtml(node.name)}" />`;
    case 'component':
      // HTML no tiene el componente de código: queda un lugar marcado.
      return `${pad}<div ${cls} data-component="${escapeHtml(node.component?.name ?? '')}"></div>`;
    default: {
      if (node.children.length === 0) return `${pad}<div ${cls}></div>`;
      const children = node.children.map((child) => htmlNode(child, depth + 1)).join('\n');
      return `${pad}<div ${cls}>\n${children}\n${pad}</div>`;
    }
  }
}

/** `index.html` y `styles.css` de la capa. */
export function exportHtml(tree: UiTree, options: { lang?: string } = {}): CodeFile[] {
  const title = escapeHtml(tree.root.name || 'Oblicua Canvas');
  const html = [
    '<!doctype html>',
    `<html lang="${options.lang ?? 'es'}">`,
    '  <head>',
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `    <title>${title}</title>`,
    '    <link rel="stylesheet" href="styles.css" />',
    '  </head>',
    '  <body>',
    htmlNode(tree.root, 2),
    '  </body>',
    '</html>',
    '',
  ].join('\n');
  return [
    { name: 'index.html', content: html },
    { name: 'styles.css', content: stylesheet(tree) },
  ];
}

// ── React ────────────────────────────────────────────────────────────────────

/** Valor de una prop en JSX. */
function jsxProp(name: string, value: string | boolean): string {
  if (value === true) return name;
  if (value === false) return `${name}={false}`;
  return `${name}=${JSON.stringify(value)}`;
}

function jsxNode(node: UiNode, depth: number): string {
  const pad = INDENT.repeat(depth);
  const cls = `className={styles.${node.className}}`;
  switch (node.element) {
    case 'text': {
      const content = (node.text ?? [])
        .map((span) => {
          const inner = span.className
            ? `<span className={styles.${span.className}}>{${JSON.stringify(span.text)}}</span>`
            : `{${JSON.stringify(span.text)}}`;
          return span.link
            ? `<a href={${JSON.stringify(safeHref(span.link))}}>${inner}</a>`
            : inner;
        })
        .join('');
      return `${pad}<p ${cls}>${content}</p>`;
    }
    case 'svg':
      return `${pad}${svgMarkup(node, true, cls)}`;
    case 'img':
      return `${pad}<img ${cls} src=${JSON.stringify(node.src ?? '')} alt=${JSON.stringify(node.name)} />`;
    case 'component': {
      const component = node.component;
      if (!component) return `${pad}<div ${cls} />`;
      const props = Object.entries(component.props).map(([key, value]) => jsxProp(key, value));
      return `${pad}<${component.name} ${[cls, ...props].join(' ')} />`;
    }
    default: {
      if (node.children.length === 0) return `${pad}<div ${cls} />`;
      const children = node.children.map((child) => jsxNode(child, depth + 1)).join('\n');
      return `${pad}<div ${cls}>\n${children}\n${pad}</div>`;
    }
  }
}

/** Componentes de código que usa el árbol, por paquete. */
function imports(tree: UiTree): Map<string, Set<string>> {
  const byPackage = new Map<string, Set<string>>();
  const visit = (node: UiNode) => {
    if (node.component) {
      const names = byPackage.get(node.component.package) ?? new Set();
      names.add(node.component.name);
      byPackage.set(node.component.package, names);
    }
    for (const child of node.children) visit(child);
  };
  visit(tree.root);
  return byPackage;
}

/** Componente de React (`<Nombre>.tsx`) con su CSS Module (`<Nombre>.module.css`). */
export function exportReact(tree: UiTree): CodeFile[] {
  const name = pascalIdentifier(tree.root.name, 'Diseno');
  const lines = [`import styles from './${name}.module.css';`];
  for (const [pkg, names] of [...imports(tree)].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`import { ${[...names].sort().join(', ')} } from ${JSON.stringify(pkg)};`);
  }
  lines.push(
    '',
    `export function ${name}() {`,
    '  return (',
    jsxNode(tree.root, 2),
    '  );',
    '}',
    '',
  );
  return [
    { name: `${name}.tsx`, content: lines.join('\n') },
    { name: `${name}.module.css`, content: stylesheet(tree) },
  ];
}

/** Archivos de texto (y las imágenes que se pasen) en un `.zip`. */
export function zipCode(
  files: readonly CodeFile[],
  binaries: readonly { name: string; bytes: Uint8Array }[] = [],
): Uint8Array {
  const encoder = new TextEncoder();
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) entries[file.name] = encoder.encode(file.content);
  for (const file of binaries) entries[file.name] = file.bytes;
  return zipSync(entries, { level: 6 });
}
