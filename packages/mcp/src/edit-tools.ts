/** Herramientas que editan (M2, ADR 0072): cada pedido es un solo paso y se ve en vivo. */
import {
  applyStyle,
  bindVariable,
  type CommandContext,
  createInstance,
  createPage,
  deleteNodes,
  groupNodes,
  moveNodes,
  type NodeId,
  stylesOf,
  variablesOf,
} from '@oblicua-canvas/core';
import type { SceneNode } from '@oblicua-canvas/format';
import { z } from 'zod';
import { childrenOf, DocumentIndex, nodeLine } from './describe';
import {
  DEFAULT_NAMES,
  defaults,
  isContainerType,
  type NodeSpec,
  NodeSpecSchema,
  toProps,
  UpdateSchema,
} from './spec';
import { defineTool, type EditOutcome, type McpTool, McpToolError } from './tool';

const CONTAINER_TYPES = new Set(['page', 'frame', 'section', 'component', 'group', 'instance']);

/** El contenedor donde va lo nuevo: una capa, una página o, si no se dice, la primera página. */
export function containerOf(ctx: CommandContext, parentId?: string, pageId?: string): NodeId {
  if (parentId !== undefined) {
    const parent = ctx.doc.get(parentId);
    if (!parent) throw new McpToolError(`No hay ninguna capa con id ${parentId}.`);
    if (!CONTAINER_TYPES.has(parent.type) || parent.type === 'instance') {
      throw new McpToolError(
        `${parent.type} "${parent.name}" no puede tener hijos: usá un frame, una section, un component o una página.`,
      );
    }
    return parentId;
  }
  if (pageId !== undefined) {
    if (ctx.doc.get(pageId)?.type !== 'page') {
      throw new McpToolError(`No hay ninguna página con id ${pageId}.`);
    }
    return pageId;
  }
  const first = ctx.doc.pages()[0];
  if (first === undefined) throw new McpToolError('El documento no tiene páginas.');
  return first;
}

function requireNode(ctx: CommandContext, id: string): Record<string, unknown> & { type: string } {
  const node = ctx.doc.get(id);
  if (!node) throw new McpToolError(`No hay ninguna capa con id ${id}.`);
  if (node.type === 'page' || node.type === 'document') {
    throw new McpToolError(`${id} es una página, no una capa.`);
  }
  return node as unknown as Record<string, unknown> & { type: string };
}

/** El árbol (poco profundo) de las capas indicadas, como queda después del cambio. */
export function describeAfter(
  outcome: EditOutcome<unknown>,
  ids: readonly NodeId[],
  depth = 2,
): string {
  const index = new DocumentIndex(outcome.file);
  const lines: string[] = [];
  const walk = (node: SceneNode, level: number) => {
    lines.push(`${'  '.repeat(level)}- ${nodeLine(node, index)}`);
    if (level + 1 < depth) for (const child of childrenOf(node)) walk(child, level + 1);
  };
  for (const id of ids) {
    const located = index.get(id);
    if (located) walk(located.node, 0);
  }
  return lines.join('\n');
}

export const createNodes = defineTool({
  name: 'create_nodes',
  title: 'Crear capas',
  description: [
    'Crea una o varias capas, con sus hijos, en un solo paso (si algo falla, no se crea nada). Se ven en vivo en el editor de quienes tienen el archivo abierto.',
    'Por defecto van en la primera página; con parentId, dentro de un frame, section o component; con pageId, en otra página.',
    'Las posiciones son relativas al padre. Dentro de un frame con auto-layout los hijos se acomodan solos (usá sizing para fill o hug).',
    'Los textos se miden de forma aproximada hasta que alguien abre el archivo en el editor.',
  ].join(' '),
  input: z.object({
    nodes: z.array(NodeSpecSchema).min(1).max(50),
    parentId: z.string().optional(),
    pageId: z.string().optional(),
    index: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Posición entre los hermanos (0 = abajo de todo); por defecto, arriba.'),
  }),
  readOnly: false,
  async run({ nodes, parentId, pageId, index }, context) {
    const outcome = await context.edit((ctx) => {
      const parent = containerOf(ctx, parentId, pageId);
      const create = (spec: NodeSpec, into: NodeId, at?: number): NodeId => {
        const { type, children, ...fields } = spec;
        if (children && children.length > 0 && !isContainerType(type)) {
          throw new McpToolError(`${type} no puede tener hijos: usá un frame.`);
        }
        const props = {
          name: DEFAULT_NAMES[type],
          ...defaults(type, ctx, into),
          ...toProps(type, fields, undefined),
        };
        const id = ctx.tx.create(type, props as never, into, at);
        for (const child of children ?? []) create(child, id);
        return id;
      };
      return nodes.map((spec, i) =>
        create(spec, parent, index === undefined ? undefined : index + i),
      );
    });
    return {
      text: `Creadas ${outcome.touched.length} capas:\n${describeAfter(outcome, outcome.result, 3)}`,
      structured: { ids: outcome.result },
    };
  },
});

const StyleRef = z.string().describe('Id o nombre del estilo; "" para quitarlo.');

export const updateNodes = defineTool({
  name: 'update_nodes',
  title: 'Cambiar capas',
  description: [
    'Cambia una o varias capas en un solo paso: posición, tamaño, giro, colores, texto y tipografía, auto-layout, etc. Solo cambia los campos que se pasan.',
    'styles aplica estilos del documento (de get_styles) y variables vincula propiedades a variables (de get_variables), por id o por nombre.',
  ].join(' '),
  input: z.object({
    updates: z
      .array(
        UpdateSchema.extend({
          styles: z
            .object({
              fill: StyleRef.optional(),
              stroke: StyleRef.optional(),
              text: StyleRef.optional(),
              effect: StyleRef.optional(),
            })
            .optional(),
          variables: z
            .record(z.string(), z.string())
            .optional()
            .describe(
              'Propiedad → variable (id o nombre): "fills/0", "strokes/0", "opacity", "cornerRadius", "strokeWeight", "width", "height", "characters", "visible". "" la desvincula.',
            ),
        }),
      )
      .min(1)
      .max(100),
  }),
  readOnly: false,
  async run({ updates }, context) {
    const outcome = await context.edit((ctx) => {
      const styles = stylesOf(ctx.doc);
      const variables = variablesOf(ctx.doc);
      for (const { id, styles: styleRefs, variables: bindings, ...fields } of updates) {
        const node = requireNode(ctx, id);
        ctx.tx.update(id, toProps(node.type, fields, node));
        for (const [kind, ref] of Object.entries(styleRefs ?? {})) {
          if (ref === undefined) continue;
          const style = ref === '' ? undefined : styles.find((s) => s.id === ref || s.name === ref);
          if (ref !== '' && !style) throw new McpToolError(`No hay ningún estilo "${ref}".`);
          applyStyle.run(ctx, {
            ids: [id],
            kind: kind as 'fill' | 'stroke' | 'text' | 'effect',
            styleId: style?.id ?? '',
          });
        }
        for (const [key, ref] of Object.entries(bindings ?? {})) {
          const variable =
            ref === '' ? undefined : variables.find((v) => v.id === ref || v.name === ref);
          if (ref !== '' && !variable) throw new McpToolError(`No hay ninguna variable "${ref}".`);
          bindVariable.run(ctx, { ids: [id], key, variableId: variable?.id ?? '' });
        }
      }
      return updates.map((update) => update.id);
    });
    return {
      text: `Cambiadas ${outcome.result.length} capas:\n${describeAfter(outcome, outcome.result, 1)}`,
    };
  },
});

export const moveNodesTool = defineTool({
  name: 'move_nodes',
  title: 'Mover capas a otro contenedor',
  description:
    'Mete capas en otro frame, section, component o página (o las reordena), sin moverlas en pantalla. Para cambiar la posición, usá update_nodes con x e y.',
  input: z.object({
    ids: z.array(z.string()).min(1).max(100),
    parentId: z.string().describe('Contenedor o página de destino.'),
    index: z.number().int().min(0).optional().describe('Posición entre los hermanos.'),
  }),
  readOnly: false,
  async run({ ids, parentId, index }, context) {
    const outcome = await context.edit((ctx) => {
      for (const id of ids) requireNode(ctx, id);
      const parent = containerOf(ctx, parentId);
      moveNodes.run(ctx, { ids, parent, ...(index === undefined ? {} : { index }) });
      return ids;
    });
    return { text: `Movidas:\n${describeAfter(outcome, outcome.result, 1)}` };
  },
});

export const deleteNodesTool = defineTool({
  name: 'delete_nodes',
  title: 'Borrar capas',
  description:
    'Borra capas (con todo lo que tienen adentro). Quien tenga el archivo abierto puede recuperarlas con el historial de versiones del editor.',
  input: z.object({ ids: z.array(z.string()).min(1).max(200) }),
  readOnly: false,
  destructive: true,
  async run({ ids }, context) {
    await context.edit((ctx) => {
      for (const id of ids) requireNode(ctx, id);
      deleteNodes.run(ctx, { ids });
    });
    return { text: `Borradas ${ids.length} capas.` };
  },
});

export const groupNodesTool = defineTool({
  name: 'group_nodes',
  title: 'Agrupar capas',
  description: 'Agrupa capas del mismo contenedor en un grupo, sin moverlas.',
  input: z.object({
    ids: z.array(z.string()).min(1).max(200),
    name: z.string().optional(),
  }),
  readOnly: false,
  async run({ ids, name }, context) {
    const outcome = await context.edit((ctx) => {
      for (const id of ids) requireNode(ctx, id);
      const parents = new Set(ids.map((id) => ctx.doc.parentOf(id)));
      if (parents.size > 1) {
        throw new McpToolError(
          'Las capas tienen que estar en el mismo contenedor para agruparlas.',
        );
      }
      return groupNodes.run(ctx, { ids, name: name ?? 'Grupo' });
    });
    return { text: `Grupo creado:\n${describeAfter(outcome, [outcome.result], 2)}` };
  },
});

export const createInstanceTool = defineTool({
  name: 'create_instance',
  title: 'Crear una instancia',
  description:
    'Crea una instancia de un componente (de get_components). Sus propiedades se cambian con update_nodes (props.propertyValues) y los textos de adentro, con update_nodes sobre la capa de texto.',
  input: z.object({
    componentId: z.string(),
    parentId: z.string().optional(),
    pageId: z.string().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    name: z.string().optional(),
  }),
  readOnly: false,
  async run({ componentId, parentId, pageId, x, y, name }, context) {
    const outcome = await context.edit((ctx) => {
      if (ctx.doc.get(componentId)?.type !== 'component') {
        throw new McpToolError(`${componentId} no es un componente.`);
      }
      const parent = containerOf(ctx, parentId, pageId);
      const id = createInstance.run(ctx, {
        componentId,
        parent,
        ...(x !== undefined || y !== undefined ? { position: { x: x ?? 0, y: y ?? 0 } } : {}),
      });
      if (name !== undefined) ctx.tx.set(id, 'name', name);
      return id;
    });
    return { text: `Instancia creada:\n${describeAfter(outcome, [outcome.result], 2)}` };
  },
});

export const createPageTool = defineTool({
  name: 'create_page',
  title: 'Crear una página',
  description: 'Crea una página nueva, de Diseño o de Pizarra, y devuelve su id.',
  input: z.object({
    name: z.string(),
    mode: z.enum(['design', 'whiteboard']).default('design'),
  }),
  readOnly: false,
  async run({ name, mode }, context) {
    const outcome = await context.edit((ctx) => {
      const id = createPage.run(ctx, { name });
      if (mode === 'whiteboard') {
        ctx.tx.set(id, 'mode', 'whiteboard');
        // El mismo fondo claro que las plantillas de pizarra del editor.
        ctx.tx.set(id, 'background', { r: 0.965, g: 0.961, b: 0.973, a: 1 });
      }
      return id;
    });
    return {
      text: `Página "${name}" creada [${outcome.result}].`,
      structured: { id: outcome.result },
    };
  },
});

/** Las herramientas que editan. */
export const EDIT_TOOLS: readonly McpTool[] = [
  createNodes,
  updateNodes,
  moveNodesTool,
  deleteNodesTool,
  groupNodesTool,
  createInstanceTool,
  createPageTool,
];
