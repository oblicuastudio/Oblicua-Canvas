/** De diseño a código (M3, ADR 0073): los mismos generadores que el modo Desarrollo. */
import { type DocumentStore, Session } from '@oblicua-canvas/core';
import {
  buildUi,
  type CodeFile,
  exportFlutter,
  exportHtml,
  exportReact,
  exportRoblox,
  exportUnity,
} from '@oblicua-canvas/export/code';
import { nodeCss, tokensCss } from '@oblicua-canvas/export/css';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { z } from 'zod';
import { defineTool, type McpTool, McpToolError } from './tool';

/** Lo más que se devuelve de código en una respuesta (para no llenar el contexto del agente). */
const MAX_CODE = 60_000;

function storeOf(file: OblicuaFile): DocumentStore {
  return Session.fromFile(file).doc;
}

function requireScene(doc: DocumentStore, id: string): void {
  const node = doc.get(id);
  if (!node) throw new McpToolError(`No hay ninguna capa con id ${id}.`);
  if (node.type === 'page' || node.type === 'document') {
    throw new McpToolError(`${id} es una página: elegí un marco de la página.`);
  }
}

const GENERATORS = {
  react: exportReact,
  html: (tree) => exportHtml(tree),
  flutter: exportFlutter,
  roblox: exportRoblox,
  unity: exportUnity,
} satisfies Record<string, (tree: ReturnType<typeof buildUi>) => CodeFile[]>;

const LANGUAGES: Record<string, string> = {
  tsx: 'tsx',
  css: 'css',
  html: 'html',
  dart: 'dart',
  luau: 'lua',
  lua: 'lua',
  uxml: 'xml',
  uss: 'css',
  cs: 'csharp',
};

export const exportCode = defineTool({
  name: 'export_code',
  title: 'Exportar a código',
  description:
    'Genera el código de una capa (normalmente un marco o un componente), con los mismos generadores que el modo Desarrollo: React (TSX + CSS module), HTML + CSS, Flutter, Roblox (Luau) o Unity (UI Toolkit). Las variables salen como tokens CSS; las imágenes, como archivos referenciados.',
  input: z.object({
    nodeId: z.string(),
    target: z.enum(['react', 'html', 'flutter', 'roblox', 'unity']).default('react'),
  }),
  readOnly: true,
  async run({ nodeId, target }, context) {
    const doc = storeOf(await context.file());
    requireScene(doc, nodeId);
    const files = GENERATORS[target](buildUi(doc, nodeId));
    let text = '';
    for (const file of files) {
      const language = LANGUAGES[file.name.split('.').pop() ?? ''] ?? '';
      text += `### ${file.name}\n\`\`\`${language}\n${file.content}\n\`\`\`\n\n`;
    }
    if (text.length > MAX_CODE) {
      text = `${text.slice(0, MAX_CODE)}\n… (cortado: exportá una capa más chica)`;
    }
    return { text: text.trim(), structured: { files: files.map((file) => file.name) } };
  },
});

export const getCss = defineTool({
  name: 'get_css',
  title: 'Ver el CSS de una capa',
  description:
    'El CSS de una capa (como el panel de inspección del modo Desarrollo), con las variables vinculadas como tokens (var(--…)) y sus valores.',
  input: z.object({ nodeId: z.string() }),
  readOnly: true,
  async run({ nodeId }, context) {
    const doc = storeOf(await context.file());
    requireScene(doc, nodeId);
    const css = nodeCss(doc, nodeId);
    const body = css.declarations.map((item) => `  ${item.property}: ${item.value};`).join('\n');
    const tokens = tokensCss(css.tokens);
    return {
      text: `\`\`\`css\n${tokens ? `${tokens}\n\n` : ''}.capa {\n${body}\n}\n\`\`\``,
      structured: { declarations: css.declarations, tokens: css.tokens },
    };
  },
});

export const CODE_TOOLS: readonly McpTool[] = [exportCode, getCss];
