/**
 * API de la cuenta (H38, ADR 0055 y 0057).
 *
 * Sin sesión:
 *   POST   /api/cuenta/registro                    { email, password, name? } -> 201 { token, cuenta }
 *   POST   /api/cuenta/entrar                      { email, password } -> { token, cuenta }
 *
 * El resto pide `Authorization: Bearer <token de la sesión>`:
 *
 *   GET    /api/cuenta                             -> { id, email, name }
 *   GET    /api/cuenta/archivos                    -> { archivos: [{ roomId, name, updatedAt, token }] }
 *   POST   /api/cuenta/archivos                    { name, roomId?, token? } -> 201 { roomId, token }
 *          Sin roomId crea una sala nueva; con roomId y su token de edición, suma esa sala.
 *   PATCH  /api/cuenta/archivos/:roomId            { name?, updatedAt?, favorite?, trashedAt?,
 *                                                     project? } -> { ok: true }
 *          `favorite` es booleano; `trashedAt` y `project`, `null` para quitarlos.
 *   DELETE /api/cuenta/archivos/:roomId            -> { ok: true }  (la sala no se borra)
 *   GET    /api/cuenta/archivos/:roomId/miniatura  -> image/png
 *   PUT    /api/cuenta/archivos/:roomId/miniatura  (image/png) -> { ok: true }
 *   GET    /api/cuenta/proyectos                   -> { proyectos: [{ id, name, createdAt }] }
 *   PUT    /api/cuenta/proyectos                   { proyectos: [...] } -> { ok: true }
 *          Reemplaza la lista entera (crear, renombrar y borrar son cambios de la lista).
 *
 * Avisos de comentarios (ADR 0086):
 *
 *   GET    /api/cuenta/avisos                      -> { avisos: [...], sinLeer }
 *   POST   /api/cuenta/avisos/leidos               { ids? } -> { sinLeer }  (sin ids, todos)
 *   POST   /api/cuenta/avisos/comentario           { roomId, threadId, nuevo, texto, menciones? }
 *          -> { avisados }. El editor lo manda al publicar en un archivo de la cuenta.
 *   GET    /api/cuenta/archivos/:roomId/personas   -> { personas: [{ id, name }] }  (para @)
 *
 * El token de cada archivo lo firma el servidor al listar: quien tiene el archivo en su cuenta
 * puede editarlo.
 */

import {
  type AccountFile,
  type AccountProject,
  type AccountStore,
  MAX_ACCOUNT_FILES,
  MAX_ACCOUNT_PROJECTS,
  MAX_THUMBNAIL_BYTES,
  normalizeEmail,
  PROJECT_ID_PATTERN,
  ROOM_ID_PATTERN,
  type UserStore,
} from './accounts.ts';
import {
  MAX_EXCERPT,
  MAX_SENT_PER_HOUR,
  type Notice,
  recipients,
  THREAD_ID_PATTERN,
  unreadCount,
} from './notices.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { type AccountUser, createSession, type VerifyAccount } from './sessions.ts';
import { createToken, verifyToken } from './tokens.ts';

export interface AccountApiOptions {
  secret: string;
  store: AccountStore;
  users: UserStore;
  verify: VerifyAccount;
  now: () => number;
  json: (status: number, body: unknown) => Response;
  corsHeaders: Record<string, string>;
}

const MAX_NAME_LENGTH = 200;
const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;
/** Después de tantos intentos fallidos seguidos, la entrada se bloquea un rato. */
const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60 * 1000;
const MAX_JSON_BYTES = 32 * 1024;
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
    // Volver a sumar un archivo que ya estaba no le borra el favorito, la papelera ni el proyecto.
    await store.put(user.id, {
      ...existing,
      roomId,
      name,
      updatedAt: validTime(body.updatedAt) ?? now(),
    });
    // Desde ahora le llegan los avisos de los comentarios de esa sala.
    await store.changeRoom(roomId, { type: 'join', member: memberOf(user) });
    const token = await createToken(options.secret, { roomId, permission: 'write' });
    return json(existing ? 200 : 201, { roomId, token });
  }

  async function update(user: AccountUser, roomId: string, request: Request): Promise<Response> {
    const file = await store.get(user.id, roomId);
    if (!file) return fail(404, 'Ese archivo no está en tu cuenta');
    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    const next: { -readonly [K in keyof AccountFile]: AccountFile[K] } = {
      ...file,
      name: cleanName(body.name) ?? file.name,
      updatedAt: validTime(body.updatedAt) ?? file.updatedAt,
    };
    if (typeof body.favorite === 'boolean') {
      if (body.favorite) next.favorite = true;
      else delete next.favorite;
    }
    if (body.trashedAt === null) delete next.trashedAt;
    else if (body.trashedAt !== undefined) {
      const at = validTime(body.trashedAt);
      if (at === undefined) return fail(400, 'Fecha de papelera inválida');
      next.trashedAt = at;
    }
    if (body.project === null) delete next.project;
    else if (body.project !== undefined) {
      if (typeof body.project !== 'string' || !PROJECT_ID_PATTERN.test(body.project)) {
        return fail(400, 'Identificador de proyecto inválido');
      }
      next.project = body.project;
    }
    await store.put(user.id, next);
    return json(200, { ok: true });
  }

  async function projects(user: AccountUser, request: Request): Promise<Response> {
    if (request.method === 'GET') {
      return json(200, { proyectos: await store.projects(user.id) });
    }
    if (request.method !== 'PUT') return fail(405, 'Método no permitido');
    const body = await readJson(request);
    if (body === null || !Array.isArray(body.proyectos)) {
      return fail(400, 'Falta la lista de proyectos');
    }
    if (body.proyectos.length > MAX_ACCOUNT_PROJECTS) {
      return fail(409, `La cuenta llegó al tope de ${MAX_ACCOUNT_PROJECTS} proyectos`);
    }
    const list: AccountProject[] = [];
    const ids = new Set<string>();
    for (const item of body.proyectos as unknown[]) {
      const entry = (typeof item === 'object' && item !== null ? item : {}) as Record<
        string,
        unknown
      >;
      const name = cleanName(entry.name);
      if (
        typeof entry.id !== 'string' ||
        !PROJECT_ID_PATTERN.test(entry.id) ||
        ids.has(entry.id) ||
        name === undefined
      ) {
        return fail(400, 'Proyecto inválido');
      }
      ids.add(entry.id);
      list.push({
        id: entry.id,
        name,
        createdAt: validTime(entry.createdAt) ?? now(),
        ...(entry.pinned === false ? { pinned: false } : {}),
      });
    }
    await store.setProjects(user.id, list);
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

  // ── Avisos (ADR 0086) ──────────────────────────────────────────────────────────

  const memberOf = (user: AccountUser) => ({
    id: user.id,
    name: (user.name ?? user.email.split('@')[0] ?? '').slice(0, 64),
  });

  /** Las salas de los archivos que ya estaban antes de los avisos (las más recientes). */
  async function joinExistingRooms(user: AccountUser): Promise<void> {
    const files = await store.list(user.id);
    files.sort((a, b) => b.updatedAt - a.updatedAt);
    for (const file of files.slice(0, 100)) {
      await store.changeRoom(file.roomId, { type: 'join', member: memberOf(user) });
    }
    await store.changeInbox(user.id, { type: 'synced' });
  }

  async function notices(user: AccountUser, path: string, request: Request): Promise<Response> {
    if (path === '/api/cuenta/avisos') {
      if (request.method !== 'GET') return fail(405, 'Método no permitido');
      let inbox = await store.inbox(user.id);
      if (!inbox.synced) {
        await joinExistingRooms(user);
        inbox = await store.inbox(user.id);
      }
      return json(200, { avisos: inbox.notices, sinLeer: unreadCount(inbox) });
    }
    if (request.method !== 'POST') return fail(405, 'Método no permitido');
    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    if (path === '/api/cuenta/avisos/leidos') {
      let ids: string[] | undefined;
      if (body.ids !== undefined) {
        if (!Array.isArray(body.ids) || body.ids.some((id) => typeof id !== 'string')) {
          return fail(400, 'Lista de avisos inválida');
        }
        ids = (body.ids as string[]).slice(0, 500);
      }
      const inbox = await store.changeInbox(user.id, { type: 'read', ...(ids ? { ids } : {}) });
      return json(200, { sinLeer: unreadCount(inbox) });
    }
    if (path !== '/api/cuenta/avisos/comentario') return fail(404, 'No existe');
    return comment(user, body);
  }

  async function comment(user: AccountUser, body: Record<string, unknown>): Promise<Response> {
    const { roomId, threadId } = body;
    if (typeof roomId !== 'string' || !ROOM_ID_PATTERN.test(roomId)) {
      return fail(400, 'Identificador de sala inválido');
    }
    if (typeof threadId !== 'string' || !THREAD_ID_PATTERN.test(threadId)) {
      return fail(400, 'Identificador de hilo inválido');
    }
    const text = typeof body.texto === 'string' ? body.texto.trim() : '';
    if (!text) return fail(400, 'Falta el texto');
    const mentions = Array.isArray(body.menciones)
      ? body.menciones.filter((id): id is string => typeof id === 'string').slice(0, 20)
      : [];
    // Solo avisa quien tiene el archivo en su cuenta (es quien puede comentarlo).
    const file = await store.get(user.id, roomId);
    if (!file) return fail(404, 'Ese archivo no está en tu cuenta');
    const hour = Math.floor(now() / 3_600_000);
    const sent = await store.changeInbox(user.id, { type: 'sent', hour });
    if ((sent.sent?.count ?? 0) > MAX_SENT_PER_HOUR) {
      return fail(429, 'Demasiados avisos seguidos. Prueba de nuevo en un rato');
    }
    const me = memberOf(user);
    await store.changeRoom(roomId, { type: 'join', member: me });
    const room = await store.changeRoom(roomId, { type: 'thread', threadId, userId: user.id });
    const to = recipients(room, {
      from: user.id,
      threadId,
      isNew: body.nuevo === true,
      mentions,
    });
    const excerpt = [...text.replace(/\s+/g, ' ')].slice(0, MAX_EXCERPT).join('');
    for (const [userId, kind] of to) {
      const notice: Notice = {
        id: crypto.randomUUID(),
        kind,
        roomId,
        threadId,
        fileName: file.name,
        from: me.name,
        excerpt,
        createdAt: now(),
      };
      await store.changeInbox(userId, { type: 'deliver', notice });
    }
    return json(200, { avisados: to.size });
  }

  async function people(user: AccountUser, roomId: string): Promise<Response> {
    if (!(await store.get(user.id, roomId))) return fail(404, 'Ese archivo no está en tu cuenta');
    const room = await store.room(roomId);
    return json(200, { personas: room.members });
  }

  async function session(user: AccountUser, status: number): Promise<Response> {
    const { token, expiresAt } = await createSession(options.secret, user, now());
    return json(status, {
      token,
      expiresAt,
      cuenta: { id: user.id, email: user.email, name: user.name ?? null },
    });
  }

  async function register(request: Request): Promise<Response> {
    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!EMAIL_PATTERN.test(email)) return fail(400, 'El mail no es válido');
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return fail(400, `La contraseña tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
    }
    const name = cleanName(body.name) ?? email.split('@')[0] ?? email;
    const user = {
      id: crypto.randomUUID(),
      email,
      name,
      password: await hashPassword(password),
      createdAt: now(),
    };
    if (!(await options.users.create(user))) {
      return fail(409, 'Ya hay una cuenta con ese mail');
    }
    return session({ id: user.id, email, name }, 201);
  }

  async function signIn(request: Request): Promise<Response> {
    const body = await readJson(request);
    if (body === null) return fail(400, 'El cuerpo tiene que ser un objeto JSON');
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const wrong = () => fail(401, 'El mail o la contraseña no coinciden');
    if (!email || !password || password.length > MAX_PASSWORD_LENGTH) return wrong();
    const user = await options.users.find(email);
    if (!user) return wrong();
    if (user.lockedUntil !== undefined && user.lockedUntil > now()) {
      return fail(429, 'Demasiados intentos. Prueba de nuevo en unos minutos');
    }
    if (!(await verifyPassword(password, user.password))) {
      const failures = (user.failures ?? 0) + 1;
      await options.users.update({
        ...user,
        failures: failures >= MAX_FAILURES ? 0 : failures,
        ...(failures >= MAX_FAILURES ? { lockedUntil: now() + LOCK_MS } : {}),
      });
      return wrong();
    }
    if (user.failures || user.lockedUntil) {
      const { failures: _f, lockedUntil: _l, ...clean } = user;
      await options.users.update(clean);
    }
    return session({ id: user.id, email: user.email, name: user.name }, 200);
  }

  /** Atiende `/api/cuenta/...`; `undefined` si la ruta no es de acá. */
  return async (request: Request, path: string): Promise<Response | undefined> => {
    if (path !== '/api/cuenta' && !path.startsWith('/api/cuenta/')) return undefined;
    if (path === '/api/cuenta/registro' || path === '/api/cuenta/entrar') {
      if (request.method !== 'POST') return fail(405, 'Método no permitido');
      return path === '/api/cuenta/registro' ? register(request) : signIn(request);
    }
    const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '');
    const user = match ? await options.verify(match[1] as string) : null;
    if (!user) return fail(401, 'Inicia sesión con tu cuenta');

    if (path === '/api/cuenta') {
      if (request.method !== 'GET') return fail(405, 'Método no permitido');
      return json(200, { id: user.id, email: user.email, name: user.name ?? null });
    }
    if (path === '/api/cuenta/proyectos') return projects(user, request);
    if (path === '/api/cuenta/avisos' || path.startsWith('/api/cuenta/avisos/')) {
      return notices(user, path, request);
    }
    if (path === '/api/cuenta/archivos') {
      if (request.method === 'GET') return list(user);
      if (request.method === 'POST') return add(user, request);
      return fail(405, 'Método no permitido');
    }
    const file = /^\/api\/cuenta\/archivos\/([^/]+)(\/miniatura|\/personas)?$/.exec(path);
    if (file === null) return fail(404, 'No existe');
    let roomId: string;
    try {
      roomId = decodeURIComponent(file[1] as string);
    } catch {
      return fail(400, 'Identificador de sala inválido');
    }
    if (!ROOM_ID_PATTERN.test(roomId)) return fail(400, 'Identificador de sala inválido');
    if (file[2] === '/personas') {
      return request.method === 'GET' ? people(user, roomId) : fail(405, 'Método no permitido');
    }
    if (file[2]) return thumbnail(user, roomId, request);
    if (request.method === 'PATCH') return update(user, roomId, request);
    if (request.method === 'DELETE') {
      const removed = await store.remove(user.id, roomId);
      if (removed) await store.changeRoom(roomId, { type: 'leave', userId: user.id });
      return removed ? json(200, { ok: true }) : fail(404, 'Ese archivo no está en tu cuenta');
    }
    return fail(405, 'Método no permitido');
  };
}
