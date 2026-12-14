/** Herramientas de la Pizarra (M3, ADR 0073): notas, formas con texto y conectores. */
import {
  addConnectorLabel,
  type CommandContext,
  createConnector,
  createShapeWithText,
  createSticky,
  type NodeId,
} from '@oblicua-canvas/core';
import { z } from 'zod';
import { pageOf } from './agent';
import { containerOf, describeAfter } from './edit-tools';
import { defineTool, type McpTool, McpToolError } from './tool';

/** Nombre con el que firma el agente (notas y comentarios). */
export const AGENT_NAME = 'Agente IA';

const StickyColor = z.enum(['yellow', 'pink', 'green', 'blue', 'violet', 'orange', 'gray']);

export const createStickies = defineTool({
  name: 'create_stickies',
  title: 'Crear notas adhesivas',
  description:
    'Crea notas adhesivas de la Pizarra (como en FigJam), firmadas por el agente. Miden 240 × 240 y crecen con el texto. Conviene usarlas en una página de Pizarra (get_document dice el modo de cada página; create_page crea una).',
  input: z.object({
    stickies: z
      .array(
        z.object({
          text: z.string(),
          x: z.number(),
          y: z.number(),
          color: StickyColor.default('yellow'),
          width: z.number().min(120).max(1000).optional(),
        }),
      )
      .min(1)
      .max(50),
    pageId: z.string().optional(),
    parentId: z.string().optional().describe('Una sección o un marco donde ponerlas.'),
  }),
  readOnly: false,
  async run({ stickies, pageId, parentId }, context) {
    const outcome = await context.edit((ctx) => {
      const parent = containerOf(ctx, parentId, pageId);
      return stickies.map((sticky) =>
        createSticky.run(ctx, {
          parent,
          x: sticky.x,
          y: sticky.y,
          color: sticky.color,
          author: AGENT_NAME,
          text: sticky.text,
          ...(sticky.width === undefined ? {} : { width: sticky.width }),
        }),
      );
    });
    return {
      text: `Creadas ${outcome.result.length} notas:\n${describeAfter(outcome, outcome.result, 1)}`,
      structured: { ids: outcome.result },
    };
  },
});

export const createShapesWithText = defineTool({
  name: 'create_shapes_with_text',
  title: 'Crear formas con texto',
  description:
    'Crea formas con texto de la Pizarra (diagramas de flujo, mapas): cuadrado, círculo, rombo, triángulo, paralelogramo, cilindro, nube o flecha, con un texto centrado. Se unen con connect.',
  input: z.object({
    shapes: z
      .array(
        z.object({
          text: z.string().default(''),
          x: z.number(),
          y: z.number(),
          width: z.number().min(40).optional(),
          height: z.number().min(40).optional(),
          shape: z
            .enum([
              'square',
              'ellipse',
              'diamond',
              'triangle',
              'parallelogram',
              'cylinder',
              'cloud',
              'arrow',
            ])
            .default('square'),
          fill: z.union([StickyColor, z.literal('white')]).default('violet'),
        }),
      )
      .min(1)
      .max(50),
    pageId: z.string().optional(),
    parentId: z.string().optional(),
  }),
  readOnly: false,
  async run({ shapes, pageId, parentId }, context) {
    const outcome = await context.edit((ctx) => {
      const parent = containerOf(ctx, parentId, pageId);
      return shapes.map((shape) =>
        createShapeWithText.run(ctx, {
          parent,
          x: shape.x,
          y: shape.y,
          shape: shape.shape,
          fill: shape.fill,
          text: shape.text,
          ...(shape.width === undefined ? {} : { width: shape.width }),
          ...(shape.height === undefined ? {} : { height: shape.height }),
        }),
      );
    });
    return {
      text: `Creadas ${outcome.result.length} formas:\n${describeAfter(outcome, outcome.result, 1)}`,
      structured: { ids: outcome.result },
    };
  },
});

const Side = z.enum(['auto', 'top', 'right', 'bottom', 'left']);
const Cap = z.enum(['none', 'arrow', 'triangle', 'circle']);

/** El centro de una capa en las coordenadas de su página. */
function centerOf(ctx: CommandContext, id: NodeId): { x: number; y: number } {
  const box = ctx.doc.worldBounds(id);
  if (!box) throw new McpToolError(`La capa ${id} no tiene tamaño para conectarla.`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export const connect = defineTool({
  name: 'connect',
  title: 'Conectar capas',
  description:
    'Une capas con conectores (flechas que las siguen cuando se mueven), por ejemplo las formas de un diagrama de flujo o las notas de un mapa. Cada conector puede llevar un texto en el medio ("Sí", "No").',
  input: z.object({
    connections: z
      .array(
        z.object({
          from: z.string(),
          to: z.string(),
          label: z.string().optional(),
          fromSide: Side.default('auto'),
          toSide: Side.default('auto'),
          lineType: z.enum(['straight', 'elbowed', 'curved']).default('elbowed'),
          startCap: Cap.default('none'),
          endCap: Cap.default('arrow'),
        }),
      )
      .min(1)
      .max(100),
  }),
  readOnly: false,
  async run({ connections }, context) {
    const outcome = await context.edit((ctx) =>
      connections.map((link) => {
        for (const id of [link.from, link.to]) {
          const node = ctx.doc.get(id);
          if (!node || node.type === 'page' || node.type === 'document') {
            throw new McpToolError(`No hay ninguna capa con id ${id}.`);
          }
        }
        if (link.from === link.to) throw new McpToolError('Un conector une dos capas distintas.');
        const page = pageOf(ctx.doc, link.from);
        if (page === undefined || page !== pageOf(ctx.doc, link.to)) {
          throw new McpToolError('Las dos capas tienen que estar en la misma página.');
        }
        const id = createConnector.run(ctx, {
          parent: page,
          start: { node: link.from, side: link.fromSide, position: centerOf(ctx, link.from) },
          end: { node: link.to, side: link.toSide, position: centerOf(ctx, link.to) },
          lineType: link.lineType,
          startCap: link.startCap,
          endCap: link.endCap,
        });
        if (link.label) {
          const label = addConnectorLabel.run(ctx, { id });
          ctx.tx.set(label, 'characters', link.label);
        }
        return id;
      }),
    );
    return {
      text: `Creados ${outcome.result.length} conectores:\n${describeAfter(outcome, outcome.result, 1)}`,
      structured: { ids: outcome.result },
    };
  },
});

export const BOARD_TOOLS: readonly McpTool[] = [createStickies, createShapesWithText, connect];
