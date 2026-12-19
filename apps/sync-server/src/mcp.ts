/**
 * La ruta del MCP de Oblicua Canvas (ADR 0071), compartida por Node y Cloudflare Workers.
 *
 *   POST /mcp            con `Authorization: Bearer <token del enlace>`
 *   POST /mcp/<token>    para clientes que no dejan poner cabeceras (conectores de claude.ai)
 *
 * El token es el de un enlace de "Compartir": dice la sala y el permiso (ver o editar). El MCP
 * es sin estado: cada pedido lee el documento de la sala en ese momento.
 */
import { handleRoomMcp, parseErrorResponse, type RoomMcpOptions } from '@oblicua-canvas/mcp';
import type { TakeScreenshot } from './screenshot.ts';
import { type RoomPermission, verifyToken } from './tokens.ts';

/** Un pedido MCP legítimo es chico; las respuestas pueden ser grandes, los pedidos no. */
const MAX_MCP_BODY_BYTES = 1024 * 1024;

export interface McpAccess {
  roomId: string;
  permission: RoomPermission;
}

export const isMcpPath = (path: string): boolean => path === '/mcp' || path.startsWith('/mcp/');

/**
 * Sin cookies ni sesiones, el permiso viaja en el token: cualquier origen puede llamar (por
 * ejemplo, un inspector de MCP en el navegador).
 */
export const MCP_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  'Access-Control-Max-Age': '86400',
};

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...MCP_CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });
}

/** Lee el token (de la cabecera o de la ruta) y lo verifica. Devuelve la respuesta de error si no sirve. */
export async function authorizeMcp(
  request: Request,
  secret: string,
  now: number = Date.now(),
): Promise<McpAccess | Response> {
  const path = new URL(request.url).pathname;
  let token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (token === undefined && path.startsWith('/mcp/')) {
    try {
      token = decodeURIComponent(path.slice('/mcp/'.length));
    } catch {
      token = undefined;
    }
  }
  const unauthorized = (error: string) =>
    json(401, { error }, { 'WWW-Authenticate': 'Bearer realm="oblicua-canvas"' });
  if (!token) return unauthorized('Falta el token de un enlace de la sala');
  const payload = await verifyToken(secret, token, now);
  if (payload === null) return unauthorized('Token inválido o vencido');
  return { roomId: payload.roomId, permission: payload.permission };
}

/** Lo que el servidor le da al MCP de una sala: leerla, cambiarla y anunciar al agente. */
export type McpRoom = Omit<RoomMcpOptions, 'permission'>;

/** Lo que hace falta de una sala del hub para el MCP. */
export interface McpHub {
  documentSnapshot(roomId: string): Promise<Uint8Array>;
  applyDocumentUpdate(roomId: string, update: Uint8Array): Promise<void>;
  announce(roomId: string, key: string, value: unknown): void;
}

/** La sala del MCP sobre el hub, con el motor de auto-layout de cada entorno. */
export function hubRoom(
  hub: McpHub,
  roomId: string,
  layoutEngine?: RoomMcpOptions['layoutEngine'],
  takeScreenshot?: TakeScreenshot,
): McpRoom {
  return {
    snapshot: () => hub.documentSnapshot(roomId),
    apply: (update) => hub.applyDocumentUpdate(roomId, update),
    announce: (key, value) => hub.announce(roomId, key, value),
    ...(layoutEngine ? { layoutEngine } : {}),
    ...(takeScreenshot ? { screenshot: (nodeId) => takeScreenshot(roomId, nodeId) } : {}),
  };
}

/** Atiende un pedido MCP ya autorizado sobre una sala. */
export async function serveMcp(
  request: Request,
  access: McpAccess,
  room: McpRoom,
): Promise<Response> {
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
  // Sin estado y sin notificaciones del servidor: no hay flujo SSE que abrir ni sesión que cerrar.
  if (request.method !== 'POST') {
    return json(405, { error: 'Método no permitido' }, { Allow: 'POST, OPTIONS' });
  }
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > MAX_MCP_BODY_BYTES) return json(413, { error: 'Pedido demasiado grande' });
  const text = await request.text();
  if (text.length > MAX_MCP_BODY_BYTES) return json(413, { error: 'Pedido demasiado grande' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, parseErrorResponse());
  }
  const result = await handleRoomMcp({ ...room, permission: access.permission }, body);
  if (result === null) return new Response(null, { status: 202, headers: MCP_CORS_HEADERS });
  return json(200, result);
}
