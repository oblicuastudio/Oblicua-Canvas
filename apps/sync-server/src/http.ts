/**
 * API HTTP mínima del servidor, escrita sobre los tipos estándar `Request`/`Response` para que
 * la compartan Node y Cloudflare Workers.
 *
 *   GET  /health                  -> { ok: true }
 *   POST /api/rooms               -> { roomId, token }   (token de escritura de una sala nueva)
 *   POST /api/rooms/:id/links     -> { token }           (requiere el token de escritura de :id)
 *   POST /api/oblicua             -> puente con OBLICUA AI (ver oblicua.ts)
 *   GET  /api/oblicua/archivo     -> descarga de un resultado de OBLICUA AI
 *   POST /api/web/capturar        -> captura una página web para importarla (solo en Node)
 *   /api/ia...                    -> IA gratis con topes (ver ai.ts)
 *   /api/cuenta/...               -> archivos de la cuenta de OBLICUA (ver account-api.ts)
 *
 * Por ahora cualquiera puede crear una sala: no hay cuentas ni cuotas. Cuando haya cuentas, este
 * es el punto donde exigir sesión y limitar la cantidad de salas por persona.
 */
import { createAccountApi } from './account-api.ts';
import type { AccountStore, UserStore } from './accounts.ts';
import { type AiOptions, createAiApi } from './ai.ts';
import { createOblicuaBridge, type OblicuaBridgeOptions } from './oblicua.ts';
import { createSessionVerifier } from './sessions.ts';
import { createToken, type RoomPermission, verifyToken } from './tokens.ts';
import { type WebCapture, WebCaptureError } from './web-capture-types.ts';

export interface HttpHandlerOptions {
  /** Secreto con el que se firman y verifican los tokens. */
  secret: string;
  /** Origen permitido por CORS para el navegador; `*` por defecto. */
  allowedOrigin?: string;
  /** Hora actual en milisegundos; se inyecta en las pruebas. */
  now?: () => number;
  /** Puente con OBLICUA AI (dirección del MCP y `fetch`, para pruebas). */
  oblicua?: OblicuaBridgeOptions;
  /** Captura de páginas web (H37). Sin ella, `/api/web/capturar` responde 501. */
  webCapture?: WebCapture;
  /**
   * Pedir una cuenta para capturar (en Cloudflare, ADR 0056): el navegador tiene un cupo
   * diario y así nadie lo gasta desde afuera.
   */
  webCaptureNeedsAccount?: boolean;
  /** Cuentas (ADR 0055 y 0057): usuarios y sus archivos. Sin ellas, `/api/cuenta` da 501. */
  accounts?: { store: AccountStore; users: UserStore };
  /** IA gratis (ADR 0082). Sin ella, `/api/ia` da 501. */
  ai?: AiOptions;
}

/** Devuelve `undefined` cuando la ruta no es de esta API, para que el llamador siga con otra cosa. */
export type HttpHandler = (request: Request) => Promise<Response | undefined>;

const MAX_BODY_BYTES = 4096;
const MAX_LINK_SECONDS = 365 * 24 * 60 * 60;
const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function createHttpHandler(options: HttpHandlerOptions): HttpHandler {
  const allowedOrigin = options.allowedOrigin ?? '*';
  const now = options.now ?? Date.now;

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    ...(allowedOrigin === '*' ? {} : { Vary: 'Origin' }),
  };

  const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
    });
  const fail = (status: number, error: string): Response => json(status, { error });
  const oblicua = createOblicuaBridge(options.oblicua ?? {}, corsHeaders, json);
  const verifySession = createSessionVerifier(options.secret, now);
  const ai = createAiApi({
    ai: options.accounts ? options.ai : undefined,
    verify: verifySession,
    now,
    json,
    corsHeaders,
  });
  const account = options.accounts
    ? createAccountApi({
        secret: options.secret,
        store: options.accounts.store,
        users: options.accounts.users,
        verify: verifySession,
        now,
        json,
        corsHeaders,
      })
    : undefined;

  async function readJson(request: Request): Promise<Record<string, unknown> | null> {
    const length = Number(request.headers.get('Content-Length') ?? 0);
    if (length > MAX_BODY_BYTES) return null;
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return null;
    try {
      const value: unknown = text.length === 0 ? {} : JSON.parse(text);
      return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }

  async function createRoom(): Promise<Response> {
    const roomId = crypto.randomUUID();
    const token = await createToken(options.secret, { roomId, permission: 'write' });
    return json(201, { roomId, token });
  }

  async function createLink(request: Request, roomId: string): Promise<Response> {
    const header = request.headers.get('Authorization') ?? '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (match === null) return fail(401, 'Falta el token de escritura de la sala');
    const caller = await verifyToken(options.secret, match[1] as string, now());
    if (caller === null || caller.roomId !== roomId) return fail(401, 'Token inválido o vencido');
    if (caller.permission !== 'write') return fail(403, 'El token solo permite leer');

    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    const { permission, expiresInSeconds } = body;
    if (permission !== 'read' && permission !== 'write') {
      return fail(400, 'permission tiene que ser "read" o "write"');
    }
    let expiresAt: number | undefined;
    if (expiresInSeconds !== undefined) {
      if (
        typeof expiresInSeconds !== 'number' ||
        !Number.isFinite(expiresInSeconds) ||
        expiresInSeconds <= 0 ||
        expiresInSeconds > MAX_LINK_SECONDS
      ) {
        return fail(400, 'expiresInSeconds tiene que ser un número positivo de hasta un año');
      }
      expiresAt = now() + Math.round(expiresInSeconds * 1000);
    }
    // Un enlace nunca dura más que el token que lo creó.
    if (caller.expiresAt !== undefined) {
      expiresAt = Math.min(expiresAt ?? caller.expiresAt, caller.expiresAt);
    }

    const token = await createToken(options.secret, {
      roomId,
      permission: permission as RoomPermission,
      ...(expiresAt === undefined ? {} : { expiresAt }),
    });
    return json(201, { token });
  }

  return async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;
    const isApi = path === '/health' || path === '/api' || path.startsWith('/api/');
    if (!isApi) return undefined;

    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: corsHeaders });

    if (path === '/health') {
      if (request.method !== 'GET' && request.method !== 'HEAD')
        return fail(405, 'Método no permitido');
      return json(200, { ok: true });
    }
    if (path === '/api/oblicua') return oblicua.call(request);
    if (path === '/api/oblicua/archivo') return oblicua.file(request, url);
    if (path === '/api/cuenta' || path.startsWith('/api/cuenta/')) {
      if (!account) return fail(501, 'Este servidor no tiene cuentas');
      return (await account(request, path)) ?? fail(404, 'No existe');
    }
    if (path === '/api/ia' || path.startsWith('/api/ia/')) {
      return (await ai(request, path)) ?? fail(404, 'No existe');
    }
    if (path === '/api/web/capturar') {
      if (request.method !== 'POST') return fail(405, 'Método no permitido');
      if (!options.webCapture) return fail(501, 'Este servidor no importa páginas web');
      if (options.webCaptureNeedsAccount) {
        const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '');
        const user = match && options.accounts ? await verifySession(match[1] as string) : null;
        if (!user) return fail(401, 'Inicia sesión para importar páginas web');
      }
      const body = await readJson(request);
      const url = body?.url;
      const width = body?.width;
      if (typeof url !== 'string' || url.length > 2048 || typeof width !== 'number') {
        return fail(400, 'Falta la dirección o el ancho');
      }
      try {
        return json(200, await options.webCapture({ url, width }));
      } catch (error) {
        if (error instanceof WebCaptureError) return fail(error.status, error.message);
        return fail(502, 'No se pudo capturar la página');
      }
    }
    if (path === '/api/rooms') {
      if (request.method !== 'POST') return fail(405, 'Método no permitido');
      return createRoom();
    }
    const link = /^\/api\/rooms\/([^/]+)\/links$/.exec(path);
    if (link !== null) {
      if (request.method !== 'POST') return fail(405, 'Método no permitido');
      let roomId: string;
      try {
        roomId = decodeURIComponent(link[1] as string);
      } catch {
        return fail(400, 'Identificador de sala inválido');
      }
      if (!ROOM_ID_PATTERN.test(roomId)) return fail(400, 'Identificador de sala inválido');
      return createLink(request, roomId);
    }
    return fail(404, 'No existe');
  };
}
