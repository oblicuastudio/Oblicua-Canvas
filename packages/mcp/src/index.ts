/**
 * @oblicua-canvas/mcp
 *
 * Servidor MCP de Oblicua Canvas (ADR 0071): las herramientas con las que un agente lee y
 * edita el documento de una sala compartida. No sabe dónde corre: el servidor de sync le da el
 * documento y el permiso del enlace.
 */

import type { OblicuaFile } from '@oblicua-canvas/format';
import { fileFromLoro } from '@oblicua-canvas/sync';
import { LoroDoc } from 'loro-crdt';
import { handleMcpMessage, type ServerInfo } from './protocol';
import { READ_TOOLS } from './read-tools';
import { type McpPermission, type McpTool, McpToolError, type ToolContext } from './tool';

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
  type McpPermission,
  type McpTool,
  McpToolError,
  type ToolContext,
  type ToolResult,
} from './tool';

/** Todas las herramientas del servidor. */
export const TOOLS: readonly McpTool[] = [...READ_TOOLS];

export const SERVER_INFO: ServerInfo = {
  name: 'oblicua-canvas',
  title: 'Oblicua Canvas',
  version: '0.1.0',
  instructions: [
    'Oblicua Canvas es un editor de diseño de interfaces (como Figma) con modo Pizarra (como FigJam).',
    'Esta conexión es a un solo archivo: el de la sala del enlace con el que te conectaste.',
    'Empezá por get_document para ver las páginas, después get_tree con poca profundidad y get_nodes para el detalle.',
    'Las posiciones son relativas al padre y las capas de cada contenedor van de abajo hacia arriba.',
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
}

/** Atiende un mensaje MCP (el cuerpo de un POST) para una sala. */
export function handleRoomMcp(options: RoomMcpOptions, body: unknown): Promise<unknown | null> {
  const context: ToolContext = {
    permission: options.permission,
    file: async () => fileFromSnapshot(await options.snapshot()),
  };
  return handleMcpMessage({ info: SERVER_INFO, tools: TOOLS, context }, body);
}
