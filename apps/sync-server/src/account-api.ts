/**
 * API de la cuenta (H38, ADR 0055). Todas las rutas piden `Authorization: Bearer <token de la
 * sesión de OBLICUA>`:
 *
 *   GET    /api/cuenta/archivos                    -> { archivos: [{ roomId, name, updatedAt, token }] }
 *   POST   /api/cuenta/archivos                    { name, roomId?, token? } -> 201 { roomId, token }
 *          Sin roomId crea una sala nueva; con roomId y su token de edición, suma esa sala.
 *   PATCH  /api/cuenta/archivos/:roomId            { name?, updatedAt? } -> { ok: true }
 *   DELETE /api/cuenta/archivos/:roomId            -> { ok: true }  (la sala no se borra)
 *   GET    /api/cuenta/archivos/:roomId/miniatura  -> image/png
 *   PUT    /api/cuenta/archivos/:roomId/miniatura  (image/png) -> { ok: true }
 *
 * El token de cada archivo lo firma el servidor al listar: quien tiene el archivo en su cuenta
 * puede editarlo.
 */

import {
  type AccountStore,
  MAX_ACCOUNT_FILES,
  MAX_THUMBNAIL_BYTES,
  ROOM_ID_PATTERN,
} from './accounts.ts';
import type { AccountUser, VerifyAccount } from './auth.ts';
import { createToken, verifyToken } from './tokens.ts';

export interface AccountApiOptions {
  secret: string;
  store: AccountStore;
  verify: VerifyAccount;
  now: () => number;
  json: (status: number, body: unknown) => Response;
  corsHeaders: Record<string, string>;
}

const MAX_NAME_LENGTH = 200;
const MAX_JSON_BYTES = 8 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

export function createAccountApi(options: AccountApiOptions) {
  const { store, json, now } = options;
  const fail = (status: number, error: string) => json(status, { error });

  async function readJson(request: Request): Promise<Record<string, unknown> | null> {
    const text = await request.text();
    if (text.length > MAX_JSON_BYTES) return null;
    try {
      const value: unknown = text.length === 0 ? {} : JSON.parse(text);
      return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }

  const cleanName = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const name = value.trim().slice(0, MAX_NAME_LENGTH);
    return name === '' ? undefined : name;
  };

  const validTime = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? Math.min(Math.round(value), now() + 60_000)
      : undefined;

  async function list(user: AccountUser): Promise<Response> {
    const files = await store.list(user.id);
    files.sort((a, b) => b.updatedAt - a.updatedAt);
    const archivos = await Promise.all(
      files.map(async (file) => ({
        ...file,
        token: await createToken(options.secret, { roomId: file.roomId, permission: 'write' }),
      })),
    );
    return json(200, { archivos });
  }

  async function add(user: AccountUser, request: Request): Promise<Response> {
    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    const name = cleanName(body.name);
    if (name === undefined) return fail(400, 'Falta el nombre');
    let roomId: string;
    if (body.roomId === undefined) {
      roomId = crypto.randomUUID();
    } else {
      if (typeof body.roomId !== 'string' || !ROOM_ID_PATTERN.test(body.roomId)) {
        return fail(400, 'Identificador de sala inválido');
      }
      // Sumar una sala que ya existe pide poder editarla.
      const claims =
        typeof body.token === 'string'
          ? await verifyToken(options.secret, body.token, now())
          : null;
      if (claims === null || claims.roomId !== body.roomId || claims.permission !== 'write') {
        return fail(403, 'Hace falta un enlace de edición de esa sala');
      }
      roomId = body.roomId;
    }
    const existing = await store.get(user.id, roomId);
    if (!existing && (await store.list(user.id)).length >= MAX_ACCOUNT_FILES) {
      return fail(409, `La cuenta llegó al tope de ${MAX_ACCOUNT_FILES} archivos`);
    }
    await store.put(user.id, { roomId, name, updatedAt: validTime(body.updatedAt) ?? now() });
    const token = await createToken(options.secret, { roomId, permission: 'write' });
    return json(existing ? 200 : 201, { roomId, token });
  }

  async function update(user: AccountUser, roomId: string, request: Request): Promise<Response> {
    const file = await store.get(user.id, roomId);
    if (!file) return fail(404, 'Ese archivo no está en tu cuenta');
    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    await store.put(user.id, {
      roomId,
      name: cleanName(body.name) ?? file.name,
      updatedAt: validTime(body.updatedAt) ?? file.updatedAt,
    });
    return json(200, { ok: true });
  }

  async function thumbnail(user: AccountUser, roomId: string, request: Request) {
    if (!(await store.get(user.id, roomId))) return fail(404, 'Ese archivo no está en tu cuenta');
    if (request.method === 'GET') {
      const png = await store.thumbnail(user.id, roomId);
      // Sin miniatura todavía: 204, que no es un error (el Inicio muestra la inicial).
      if (!png) return new Response(null, { status: 204, headers: options.corsHeaders });
      return new Response(png as Uint8Array<ArrayBuffer>, {
        status: 200,
        headers: {
          ...options.corsHeaders,
          'Content-Type': 'image/png',
          'Cache-Control': 'private, no-cache',
        },
      });
    }
    if (request.method !== 'PUT') return fail(405, 'Método no permitido');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_THUMBNAIL_BYTES) return fail(413, 'La miniatura es demasiado grande');
    if (!PNG_MAGIC.every((byte, i) => bytes[i] === byte)) {
      return fail(400, 'La miniatura tiene que ser PNG');
    }
    await store.setThumbnail(user.id, roomId, bytes);
    return json(200, { ok: true });
  }

  /** Atiende `/api/cuenta/...`; `undefined` si la ruta no es de acá. */
  return async (request: Request, path: string): Promise<Response | undefined> => {
    if (path !== '/api/cuenta' && !path.startsWith('/api/cuenta/')) return undefined;
    const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '');
    const user = match ? await options.verify(match[1] as string) : null;
    if (!user) return fail(401, 'Inicia sesión con tu cuenta de OBLICUA');

    if (path === '/api/cuenta') {
      if (request.method !== 'GET') return fail(405, 'Método no permitido');
      return json(200, { id: user.id, email: user.email ?? null });
    }
    if (path === '/api/cuenta/archivos') {
      if (request.method === 'GET') return list(user);
      if (request.method === 'POST') return add(user, request);
      return fail(405, 'Método no permitido');
    }
    const file = /^\/api\/cuenta\/archivos\/([^/]+)(\/miniatura)?$/.exec(path);
    if (file === null) return fail(404, 'No existe');
    let roomId: string;
    try {
      roomId = decodeURIComponent(file[1] as string);
    } catch {
      return fail(400, 'Identificador de sala inválido');
    }
    if (!ROOM_ID_PATTERN.test(roomId)) return fail(400, 'Identificador de sala inválido');
    if (file[2]) return thumbnail(user, roomId, request);
    if (request.method === 'PATCH') return update(user, roomId, request);
    if (request.method === 'DELETE') {
      const removed = await store.remove(user.id, roomId);
      return removed ? json(200, { ok: true }) : fail(404, 'Ese archivo no está en tu cuenta');
    }
    return fail(405, 'Método no permitido');
  };
}
