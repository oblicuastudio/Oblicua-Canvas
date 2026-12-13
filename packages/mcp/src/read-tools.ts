/** Herramientas de lectura (M1): ven el documento de la sala sin cambiarlo. */
import type { SceneNode } from '@oblicua-canvas/format';
import { z } from 'zod';
import {
  childrenOf,
  DocumentIndex,
  type Located,
  nodeDetail,
  nodeLine,
  paintSummary,
  pathOf,
  variableValue,
} from './describe';
import { defineTool, type McpTool, McpToolError, type ToolContext } from './tool';

async function indexOf(context: ToolContext): Promise<DocumentIndex> {
  return new DocumentIndex(await context.file());
}

const MODE_NAMES = { design: 'Diseño', whiteboard: 'Pizarra' } as const;

export const getDocument = defineTool({
  name: 'get_document',
  title: 'Ver el documento',
  description:
    'Resumen del documento de la sala: nombre, páginas (id, nombre, modo Diseño o Pizarra y cantidad de capas) y cuántos componentes, variables, estilos y comentarios tiene. Conviene llamarla primero.',
  input: z.object({}),
  readOnly: true,
  async run(_args, context) {
    const index = await indexOf(context);
    const { document } = index.file;
    const pages = index.pages.map((page) => ({
      id: page.id,
      name: page.name,
      mode: page.mode ?? 'design',
      topLevel: page.children.length,
      layers: index.countBelow(page.children),
    }));
    let components = 0;
    for (const { node } of index.all()) if (node.type === 'component') components++;
    const openComments = (index.file.comments ?? []).filter((thread) => !thread.resolved).length;
    const lines = [
      `Documento "${document.name}" (formato ${index.file.formatVersion})`,
      '',
      'Páginas:',
      ...pages.map(
        (page) =>
          `- "${page.name}" [${page.id}] · ${MODE_NAMES[page.mode]} · ${page.topLevel} capas arriba de todo, ${page.layers} en total`,
      ),
      '',
      `Componentes: ${components} · Variables: ${document.variables.length} en ${document.variableCollections.length} colecciones · Estilos: ${document.styles.length} · Comentarios abiertos: ${openComments}`,
    ];
    return {
      text: lines.join('\n'),
      structured: {
        name: document.name,
        formatVersion: index.file.formatVersion,
        pages,
        components,
        variables: document.variables.length,
        collections: document.variableCollections.length,
        styles: document.styles.length,
        openComments,
      },
    };
  },
});

const MAX_TREE_LINES = 2000;

export const getTree = defineTool({
  name: 'get_tree',
  title: 'Ver el árbol de capas',
  description:
    'Árbol de capas de una página o de una capa, con una línea por capa: tipo, nombre, [id], tamaño, posición relativa al padre, texto y rellenos. Los hijos van de abajo hacia arriba (el último se dibuja encima). Usá `depth` para no traer todo de una vez y `get_nodes` para el detalle.',
  input: z.object({
    pageId: z
      .string()
      .optional()
      .describe('Página (por defecto, la primera). Se ignora si se da nodeId.'),
    nodeId: z.string().optional().describe('Capa desde la que mostrar el árbol.'),
    depth: z
      .number()
      .int()
      .min(1)
      .max(12)
      .default(3)
      .describe('Cuántos niveles bajar (por defecto 3).'),
    maxLines: z.number().int().min(10).max(MAX_TREE_LINES).default(400),
  }),
  readOnly: true,
  async run({ pageId, nodeId, depth, maxLines }, context) {
    const index = await indexOf(context);
    let roots: readonly SceneNode[];
    let header: string;
    if (nodeId !== undefined) {
      const located = index.get(nodeId);
      if (!located) throw new McpToolError(`No hay ninguna capa con id ${nodeId}.`);
      roots = [located.node];
      header = `En ${pathOf(located)}:`;
    } else {
      const page = pageId === undefined ? index.pages[0] : index.page(pageId);
      if (!page) throw new McpToolError(`No hay ninguna página con id ${pageId}.`);
      roots = page.children;
      header = `Página "${page.name}" [${page.id}]${page.children.length === 0 ? ': vacía' : ':'}`;
    }
    const lines = [header];
    let truncated = false;
    const walk = (nodes: readonly SceneNode[], level: number) => {
      for (const node of nodes) {
        if (lines.length > maxLines) {
          truncated = true;
          return;
        }
        const children = childrenOf(node);
        const hidden =
          level >= depth && children.length > 0 ? ` · (+${children.length} hijos sin mostrar)` : '';
        lines.push(`${'  '.repeat(level - 1)}- ${nodeLine(node, index)}${hidden}`);
        if (level < depth) walk(children, level + 1);
      }
    };
    walk(roots, 1);
    if (truncated) lines.push(`… (cortado en ${maxLines} líneas: bajá depth o pedí una capa)`);
    return { text: lines.join('\n') };
  },
});

export const getNodes = defineTool({
  name: 'get_nodes',
  title: 'Ver capas en detalle',
  description:
    'Todas las propiedades de una o varias capas, en el formato de Oblicua Canvas (JSON): transformación (matriz [a, b, c, d, e, f] relativa al padre), tamaño, rellenos, trazos, efectos, texto y estilos, auto-layout, variables vinculadas, etc. Los hijos vienen resumidos.',
  input: z.object({
    ids: z.array(z.string()).min(1).max(20).describe('Ids de las capas (hasta 20).'),
  }),
  readOnly: true,
  async run({ ids }, context) {
    const index = await indexOf(context);
    const missing = ids.filter((id) => !index.get(id));
    if (missing.length === ids.length) {
      throw new McpToolError(`No hay capas con esos ids: ${missing.join(', ')}.`);
    }
    const nodes = ids.flatMap((id) => {
      const located = index.get(id);
      return located ? [nodeDetail(located)] : [];
    });
    const note = missing.length > 0 ? `No existen: ${missing.join(', ')}\n` : '';
    return { text: `${note}${JSON.stringify(nodes, null, 1)}`, structured: { nodes, missing } };
  },
});

export const findNodes = defineTool({
  name: 'find_nodes',
  title: 'Buscar capas',
  description:
    'Busca capas por tipo, por nombre o por el texto que muestran, en todo el documento o en una página. Devuelve una línea por capa con su ruta (página / padres).',
  input: z.object({
    type: z
      .string()
      .optional()
      .describe(
        'Tipo exacto: frame, group, rectangle, ellipse, text, component, instance, section, sticky, shapeWithText, connector, vector…',
      ),
    name: z.string().optional().describe('Nombre exacto.'),
    nameContains: z.string().optional().describe('Parte del nombre (sin distinguir mayúsculas).'),
    text: z.string().optional().describe('Parte del texto visible (sin distinguir mayúsculas).'),
    pageId: z.string().optional(),
    limit: z.number().int().min(1).max(200).default(50),
  }),
  readOnly: true,
  async run({ type, name, nameContains, text, pageId, limit }, context) {
    const index = await indexOf(context);
    if (pageId !== undefined && !index.page(pageId)) {
      throw new McpToolError(`No hay ninguna página con id ${pageId}.`);
    }
    const fold = (value: string) =>
      value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase();
    const matches: Located[] = [];
    let total = 0;
    for (const located of index.all()) {
      const { node, page } = located;
      if (pageId !== undefined && page.id !== pageId) continue;
      if (type !== undefined && node.type !== type) continue;
      if (name !== undefined && node.name !== name) continue;
      if (nameContains !== undefined && !fold(node.name).includes(fold(nameContains))) continue;
      if (text !== undefined) {
        // El texto de una nota vive en su hijo de texto: se busca en el nodo de texto.
        if (node.type !== 'text' || !fold(node.characters).includes(fold(text))) continue;
      }
      total++;
      if (matches.length < limit) matches.push(located);
    }
    if (total === 0) return { text: 'No hay capas que coincidan.' };
    const lines = matches.map(
      (located) => `- ${pathOf(located)} › ${nodeLine(located.node, index)}`,
    );
    if (total > matches.length) lines.push(`… y ${total - matches.length} más (subí limit)`);
    return { text: `${total} capas:\n${lines.join('\n')}` };
  },
});

export const getComponents = defineTool({
  name: 'get_components',
  title: 'Ver los componentes',
  description:
    'Los componentes del documento (y sus conjuntos de variantes): id, nombre, página, descripción, propiedades y cuántas instancias tiene cada uno.',
  input: z.object({}),
  readOnly: true,
  async run(_args, context) {
    const index = await indexOf(context);
    const instances = new Map<string, number>();
    for (const { node } of index.all()) {
      if (node.type === 'instance') {
        instances.set(node.componentId, (instances.get(node.componentId) ?? 0) + 1);
      }
    }
    const lines: string[] = [];
    const components: Record<string, unknown>[] = [];
    for (const located of index.all()) {
      const { node } = located;
      if (node.type !== 'component' && node.type !== 'componentSet') continue;
      const properties = Object.entries(node.propertyDefinitions).map(
        ([key, definition]) => `${key} (${definition.type})`,
      );
      const set = located.ancestors.at(-1);
      const inSet = set?.type === 'componentSet' ? ` · variante de "${set.name}"` : '';
      const count = node.type === 'component' ? (instances.get(node.id) ?? 0) : undefined;
      lines.push(
        [
          `- ${node.type === 'componentSet' ? 'conjunto' : 'componente'} "${node.name}" [${node.id}]`,
          `en ${pathOf(located)}${inSet}`,
          ...(count === undefined ? [] : [`${count} instancias`]),
          ...(properties.length > 0 ? [`propiedades: ${properties.join(', ')}`] : []),
          ...(node.description ? [`"${node.description}"`] : []),
        ].join(' · '),
      );
      components.push({
        id: node.id,
        type: node.type,
        name: node.name,
        page: located.page.id,
        description: node.description,
        propertyDefinitions: node.propertyDefinitions,
        ...(count === undefined ? {} : { instances: count }),
      });
    }
    return {
      text: lines.length > 0 ? lines.join('\n') : 'El documento no tiene componentes.',
      structured: { components },
    };
  },
});

export const getVariables = defineTool({
  name: 'get_variables',
  title: 'Ver las variables',
  description:
    'Las variables del documento por colección, con el valor en cada modo (colores en hex; los alias, con el nombre de la variable a la que apuntan).',
  input: z.object({}),
  readOnly: true,
  async run(_args, context) {
    const { document } = await context.file();
    const { variableCollections: collections, variables } = document;
    if (collections.length === 0) return { text: 'El documento no tiene variables.' };
    const lines: string[] = [];
    for (const collection of collections) {
      lines.push(
        `Colección "${collection.name}" [${collection.id}] · modos: ${collection.modes.map((mode) => mode.name).join(', ')}`,
      );
      for (const variable of variables.filter((item) => item.collectionId === collection.id)) {
        const values = collection.modes
          .map((mode) => {
            const value = variable.valuesByMode[mode.id];
            return `${mode.name}: ${value === undefined ? '—' : variableValue(value, variables)}`;
          })
          .join(' · ');
        lines.push(`  - ${variable.type} "${variable.name}" [${variable.id}] · ${values}`);
      }
    }
    return { text: lines.join('\n'), structured: { collections, variables } };
  },
});

export const getStyles = defineTool({
  name: 'get_styles',
  title: 'Ver los estilos',
  description: 'Los estilos locales del documento: de color, de texto y de efectos.',
  input: z.object({}),
  readOnly: true,
  async run(_args, context) {
    const { document } = await context.file();
    if (document.styles.length === 0) return { text: 'El documento no tiene estilos.' };
    const lines = document.styles.map((style) => {
      switch (style.type) {
        case 'paint':
          return `- color "${style.name}" [${style.id}] · ${style.paints.map(paintSummary).join(', ')}`;
        case 'text':
          return `- texto "${style.name}" [${style.id}] · ${style.style.fontFamily} ${style.style.fontWeight} ${style.style.fontSize}px`;
        default:
          return `- efectos "${style.name}" [${style.id}] · ${style.effects.map((effect) => effect.type).join(', ')}`;
      }
    });
    return { text: lines.join('\n'), structured: { styles: document.styles } };
  },
});

/** Las herramientas de lectura, en el orden en que conviene usarlas. */
export const READ_TOOLS: readonly McpTool[] = [
  getDocument,
  getTree,
  getNodes,
  findNodes,
  getComponents,
  getVariables,
  getStyles,
];
