/** Comentarios y prototipo (M3, ADR 0073). */
import type { SceneNode } from '@oblicua-canvas/format';
import type { NewComment } from '@oblicua-canvas/sync';
import { z } from 'zod';
import { AGENT_NAME } from './board-tools';
import { DocumentIndex, pathOf } from './describe';
import { defineTool, type McpTool, McpToolError } from './tool';

export const getComments = defineTool({
  name: 'get_comments',
  title: 'Ver los comentarios',
  description:
    'Los hilos de comentarios del archivo: dónde están (página y capa), quién escribió qué y cuándo. Por defecto, solo los abiertos.',
  input: z.object({
    includeResolved: z.boolean().default(false),
  }),
  readOnly: true,
  async run({ includeResolved }, context) {
    const file = await context.file();
    const index = new DocumentIndex(file);
    const threads = (file.comments ?? []).filter((thread) => includeResolved || !thread.resolved);
    if (threads.length === 0) {
      return { text: includeResolved ? 'No hay comentarios.' : 'No hay comentarios abiertos.' };
    }
    const lines: string[] = [];
    for (const thread of threads) {
      const page = index.page(thread.page)?.name ?? thread.page;
      const anchor = thread.node ? index.get(thread.node) : undefined;
      const where = anchor
        ? `en "${anchor.node.name}" [${anchor.node.id}] (${pathOf(anchor)})`
        : `en la página "${page}", (${Math.round(thread.position.x)}, ${Math.round(thread.position.y)})`;
      lines.push(`Hilo [${thread.id}] ${where}${thread.resolved ? ' · resuelto' : ''}`);
      for (const message of thread.messages) {
        lines.push(
          `  - ${message.author} (${message.createdAt.slice(0, 16).replace('T', ' ')}): ${message.body}`,
        );
      }
    }
    return { text: lines.join('\n'), structured: { threads } };
  },
});

export const addComment = defineTool({
  name: 'add_comment',
  title: 'Comentar',
  description:
    'Abre un hilo de comentario firmado por el agente: sobre una capa (nodeId) o en un punto de una página (pageId, x, y). Sirve para dejar una revisión o una pregunta a quien diseña.',
  input: z.object({
    text: z.string().min(1).max(10_000),
    nodeId: z.string().optional(),
    pageId: z.string().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
  }),
  readOnly: false,
  async run({ text, nodeId, pageId, x, y }, context) {
    const index = new DocumentIndex(await context.file());
    let input: NewComment;
    if (nodeId !== undefined) {
      const located = index.get(nodeId);
      if (!located) throw new McpToolError(`No hay ninguna capa con id ${nodeId}.`);
      // El comentario va en la esquina de arriba a la derecha de la capa.
      const width = 'size' in located.node ? located.node.size.width : 0;
      const world = worldPosition(located.ancestors, located.node);
      input = {
        page: located.page.id,
        position: { x: world.x + width, y: world.y },
        anchor: { node: nodeId, offset: { x: width, y: 0 } },
        author: AGENT_NAME,
        body: text,
      };
    } else {
      const page = pageId === undefined ? index.pages[0] : index.page(pageId);
      if (!page) throw new McpToolError(`No hay ninguna página con id ${pageId}.`);
      input = {
        page: page.id,
        position: { x: x ?? 0, y: y ?? 0 },
        author: AGENT_NAME,
        body: text,
      };
    }
    const threadId = await context.comments((store) => store.create(input));
    return { text: `Comentario abierto [${threadId}].`, structured: { threadId } };
  },
});

/** Posición en la página sumando las traslaciones de los padres (sin giros, alcanza para anclar). */
function worldPosition(ancestors: readonly SceneNode[], node: SceneNode): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const item of [...ancestors, node]) {
    x += item.transform[4];
    y += item.transform[5];
  }
  return { x, y };
}

export const replyComment = defineTool({
  name: 'reply_comment',
  title: 'Responder un comentario',
  description: 'Responde en un hilo de comentarios (de get_comments), firmado por el agente.',
  input: z.object({ threadId: z.string(), text: z.string().min(1).max(10_000) }),
  readOnly: false,
  async run({ threadId, text }, context) {
    await context.comments((store) => {
      if (!store.thread(threadId)) throw new McpToolError(`No hay ningún hilo ${threadId}.`);
      return store.reply(threadId, AGENT_NAME, text);
    });
    return { text: 'Respuesta enviada.' };
  },
});

export const resolveComment = defineTool({
  name: 'resolve_comment',
  title: 'Resolver un comentario',
  description: 'Marca un hilo como resuelto (o lo vuelve a abrir con resolved: false).',
  input: z.object({ threadId: z.string(), resolved: z.boolean().default(true) }),
  readOnly: false,
  async run({ threadId, resolved }, context) {
    await context.comments((store) => {
      if (!store.thread(threadId)) throw new McpToolError(`No hay ningún hilo ${threadId}.`);
      store.setResolved(threadId, resolved);
    });
    return { text: resolved ? 'Hilo resuelto.' : 'Hilo abierto de nuevo.' };
  },
});

export const getPrototype = defineTool({
  name: 'get_prototype',
  title: 'Ver el prototipo',
  description:
    'Los flujos del prototipo: el marco de inicio de cada página y cada interacción (qué capa, con qué gesto, a dónde lleva y con qué transición).',
  input: z.object({ pageId: z.string().optional() }),
  readOnly: true,
  async run({ pageId }, context) {
    const index = new DocumentIndex(await context.file());
    const pages = pageId === undefined ? index.pages : index.pages.filter((p) => p.id === pageId);
    if (pages.length === 0) throw new McpToolError(`No hay ninguna página con id ${pageId}.`);
    const lines: string[] = [];
    const TRIGGERS = { click: 'clic', hover: 'pasar el puntero', 'after-delay': 'después de' };
    for (const page of pages) {
      const interactions: string[] = [];
      for (const located of index.all()) {
        if (located.page.id !== page.id) continue;
        for (const interaction of located.node.interactions ?? []) {
          const trigger =
            interaction.trigger === 'after-delay'
              ? `${TRIGGERS['after-delay']} ${interaction.delay} ms`
              : TRIGGERS[interaction.trigger];
          const { action } = interaction;
          let target: string;
          if (action.type === 'navigate') {
            const destination = index.get(action.destination)?.node.name ?? action.destination;
            target = `ir a "${destination}" [${action.destination}] (${action.transition.type}, ${action.transition.duration} ms)`;
          } else if (action.type === 'back') target = 'volver';
          else target = `abrir ${action.url}`;
          interactions.push(
            `  - "${located.node.name}" [${located.node.id}] (${pathOf(located)}): ${trigger} → ${target}`,
          );
        }
      }
      const start = page.prototypeStart ? index.get(page.prototypeStart)?.node.name : undefined;
      lines.push(
        `Página "${page.name}" [${page.id}] · inicio: ${start ? `"${start}"` : 'sin marcar'}`,
        ...(interactions.length > 0 ? interactions : ['  (sin interacciones)']),
      );
    }
    return { text: lines.join('\n') };
  },
});

export const COLLAB_TOOLS: readonly McpTool[] = [
  getComments,
  addComment,
  replyComment,
  resolveComment,
  getPrototype,
];
