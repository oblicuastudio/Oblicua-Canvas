/**
 * @oblicua-canvas/mcp
 *
 * Servidor MCP de Oblicua Canvas (ADR 0071): las herramientas con las que un agente lee y
 * edita el documento de una sala compartida. No sabe dónde corre: el servidor de sync le da el
 * documento y el permiso del enlace.
 */

import { type CommandContext, type LayoutEngine, ModelError } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import {
  CommentStore,
  CommentsReadOnlyError,
  fileFromLoro,
  openLoroSession,
} from '@oblicua-canvas/sync';
import { LoroDoc } from 'loro-crdt';
import {
  AGENT_PRESENCE_KEY,
  agentPresence,
  agentTurn,
  approximateTextMeasurer,
  type TurnResult,
} from './agent';
import { BOARD_TOOLS } from './board-tools';
import { CODE_TOOLS } from './code-tools';
import { COLLAB_TOOLS } from './collab-tools';
import { EDIT_TOOLS } from './edit-tools';
import { handleMcpMessage, type ServerInfo } from './protocol';
import { READ_TOOLS } from './read-tools';
import { SCREENSHOT_TOOLS } from './screenshot-tool';
import {
  type EditOutcome,
  type McpPermission,
  type McpTool,
  McpToolError,
  type Screenshot,
  type ToolContext,
} from './tool';

export { AGENT_PRESENCE_KEY, approximateTextMeasurer, parseHex } from './agent';
export { EDIT_TOOLS } from './edit-tools';
export {
  availableTools,
  handleMcpMessage,
  PROTOCOL_VERSIONS,
  parseErrorResponse,
  RpcError,
  type ServerInfo,
} from './protocol';
export { READ_TOOLS } from './read-tools';
export {
  defineTool,
  type EditOutcome,
  type McpPermission,
  type McpTool,
  McpToolError,
  type Screenshot,
  type ToolContext,
  type ToolResult,
} from './tool';

/** Todas las herramientas del servidor. */
export const TOOLS: readonly McpTool[] = [
  ...READ_TOOLS,
  ...EDIT_TOOLS,
  ...BOARD_TOOLS,
  ...COLLAB_TOOLS,
  ...CODE_TOOLS,
  ...SCREENSHOT_TOOLS,
];

export const SERVER_INFO: ServerInfo = {
  name: 'oblicua-canvas',
  title: 'Oblicua Canvas',
  version: '0.1.0',
  instructions: [
    'Oblicua Canvas es un editor de diseño de interfaces (como Figma) con modo Pizarra (como FigJam).',
    'Esta conexión es a un solo archivo: el de la sala del enlace con el que te conectaste.',
    'Empezá por get_document para ver las páginas, después get_tree con poca profundidad y get_nodes para el detalle.',
    'Las posiciones son relativas al padre y las capas de cada contenedor van de abajo hacia arriba.',
    'Si el enlace permite editar, cada herramienta de edición es un solo paso que se ve en vivo en el editor: leé antes de cambiar, preferí frames con auto-layout para armar pantallas y pasá colores en hex. Al terminar un grupo de cambios, mirá el marco con get_screenshot y corregí lo que no haya quedado bien.',
  ].join(' '),
};

/** Lee el documento de una sala a partir de su snapshot de Loro. */
export function fileFromSnapshot(snapshot: Uint8Array): OblicuaFile {
  if (snapshot.length === 0) throw emptyRoom();
  const doc = new LoroDoc();
  try {
    doc.import(snapshot);
    return fileFromLoro(doc);
  } catch (error) {
    if (error instanceof McpToolError) throw error;
    throw emptyRoom();
  } finally {
    doc.free();
  }
}

const emptyRoom = () =>
  new McpToolError(
    'La sala todavía no tiene un documento: abrí el enlace en el editor una vez para crearlo.',
  );

export interface RoomMcpOptions {
  permission: McpPermission;
  /** El snapshot de Loro del documento de la sala, tal como está ahora. */
  snapshot(): Promise<Uint8Array>;
  /** Aplica un cambio de Loro a la sala y lo manda a quienes la tienen abierta. */
  apply?(update: Uint8Array): Promise<void>;
  /** Publica la presencia del agente en la sala (si hay alguien para verla). */
  announce?(key: string, state: Record<string, unknown>): Promise<void> | void;
  /** Motor de auto-layout; sin él, los auto-layout se acomodan cuando alguien abre el archivo. */
  layoutEngine?(): Promise<LayoutEngine | undefined>;
  /** Captura una capa o una página con un navegador (M4). */
  screenshot?(nodeId: string): Promise<Screenshot>;
}

/**
 * Un cambio del agente: abre el documento de la sala en un Loro propio, corre el cambio como un
 * solo comando del núcleo (con las reglas de siempre: auto-layout, estilos, textos) y manda a
 * la sala solo lo nuevo. Si algo falla, no se manda nada.
 */
async function editRoom<R>(
  options: RoomMcpOptions,
  body: (ctx: CommandContext) => R,
): Promise<EditOutcome<R>> {
  if (!options.apply) throw new McpToolError('Este servidor no permite editar.');
  const snapshot = await options.snapshot();
  if (snapshot.length === 0) throw emptyRoom();
  const engine = await options.layoutEngine?.();
  const doc = new LoroDoc();
  try {
    doc.import(snapshot);
    const start = doc.oplogVersion();
    const { session, backend } = openLoroSession(doc, { textMeasurer: approximateTextMeasurer });
    try {
      if (engine) session.setLayoutEngine(engine);
      let turn: TurnResult<R>;
      try {
        turn = session.execute(
          agentTurn,
          body as (ctx: CommandContext) => unknown,
        ) as TurnResult<R>;
      } catch (error) {
        if (error instanceof ModelError) throw new McpToolError(error.message);
        throw error;
      }
      const end = doc.oplogVersion();
      const changed = end.compare(start) !== 0;
      end.free();
      if (changed) await options.apply(doc.export({ mode: 'update', from: start }));
      start.free();
      const presence = agentPresence(turn);
      if (presence && options.announce) await options.announce(AGENT_PRESENCE_KEY, presence);
      return { result: turn.result, touched: turn.touched, file: session.toFile() };
    } finally {
      session.dispose();
      backend.dispose();
    }
  } finally {
    doc.free();
  }
}

/** Cambia los comentarios de la sala sobre una copia de su documento y manda solo lo nuevo. */
async function editComments<R>(
  options: RoomMcpOptions,
  body: (store: CommentStore) => R,
): Promise<R> {
  if (!options.apply) throw new McpToolError('Este servidor no permite editar.');
  const snapshot = await options.snapshot();
  if (snapshot.length === 0) throw emptyRoom();
  const doc = new LoroDoc();
  try {
    doc.import(snapshot);
    const start = doc.oplogVersion();
    const store = new CommentStore(doc);
    try {
      let result: R;
      try {
        result = body(store);
      } catch (error) {
        if (error instanceof CommentsReadOnlyError) throw new McpToolError(error.message);
        throw error;
      }
      await options.apply(doc.export({ mode: 'update', from: start }));
      return result;
    } finally {
      start.free();
      store.dispose();
    }
  } finally {
    doc.free();
  }
}

/** Atiende un mensaje MCP (el cuerpo de un POST) para una sala. */
export function handleRoomMcp(options: RoomMcpOptions, body: unknown): Promise<unknown | null> {
  const context: ToolContext = {
    permission: options.permission,
    file: async () => fileFromSnapshot(await options.snapshot()),
    edit: (edit) => editRoom(options, edit),
    comments: (body) => editComments(options, body),
    screenshot: options.screenshot?.bind(options),
  };
  return handleMcpMessage({ info: SERVER_INFO, tools: TOOLS, context }, body);
}
