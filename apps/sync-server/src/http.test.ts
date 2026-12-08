import { beforeEach, describe, expect, it } from 'vitest';
import { createHttpHandler, type HttpHandler } from './http.ts';
import { createToken, verifyToken } from './tokens.ts';

const SECRET = 'secreto-de-prueba';
const NOW = 1_000_000;

let handle: HttpHandler;

beforeEach(() => {
  handle = createHttpHandler({ secret: SECRET, now: () => NOW });
});

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await handle(new Request(`http://servidor${path}`, init));
  if (response === undefined) throw new Error(`Sin respuesta para ${path}`);
  return response;
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

async function createRoom(): Promise<{ roomId: string; token: string }> {
  return (await (await call('/api/rooms', { method: 'POST' })).json()) as {
    roomId: string;
    token: string;
  };
}

describe('API HTTP', () => {
  it('GET /health responde ok', async () => {
    const response = await call('/health');
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it('deja pasar las rutas que no son suyas', async () => {
    await expect(handle(new Request('http://servidor/otra-cosa'))).resolves.toBeUndefined();
  });

  it('POST /api/rooms crea una sala con un token de escritura', async () => {
    const response = await call('/api/rooms', { method: 'POST' });
    expect(response.status).toBe(201);
    const { roomId, token } = (await response.json()) as { roomId: string; token: string };
    expect(roomId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(verifyToken(SECRET, token, NOW)).resolves.toEqual({ roomId, permission: 'write' });
    expect((await createRoom()).roomId).not.toBe(roomId);
  });

  it('crea un enlace de lectura con el token de escritura', async () => {
    const { roomId, token } = await createRoom();
    const response = await call(`/api/rooms/${roomId}/links`, {
      ...json({ permission: 'read' }),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    expect(response.status).toBe(201);
    const link = (await response.json()) as { token: string };
    await expect(verifyToken(SECRET, link.token, NOW)).resolves.toEqual({
      roomId,
      permission: 'read',
    });
  });

  it('el enlace puede vencer, y nunca después que el token que lo creó', async () => {
    const { roomId } = await createRoom();
    const limited = await createToken(SECRET, {
      roomId,
      permission: 'write',
      expiresAt: NOW + 60_000,
    });
    const headers = { Authorization: `Bearer ${limited}` };

    const short = await call(`/api/rooms/${roomId}/links`, {
      ...json({ permission: 'read', expiresInSeconds: 10 }),
      headers,
    });
    const shortToken = ((await short.json()) as { token: string }).token;
    expect((await verifyToken(SECRET, shortToken, NOW))?.expiresAt).toBe(NOW + 10_000);

    const long = await call(`/api/rooms/${roomId}/links`, {
      ...json({ permission: 'write', expiresInSeconds: 3600 }),
      headers,
    });
    const longToken = ((await long.json()) as { token: string }).token;
    expect((await verifyToken(SECRET, longToken, NOW))?.expiresAt).toBe(NOW + 60_000);

    const unbounded = await call(`/api/rooms/${roomId}/links`, {
      ...json({ permission: 'read' }),
      headers,
    });
    const unboundedToken = ((await unbounded.json()) as { token: string }).token;
    expect((await verifyToken(SECRET, unboundedToken, NOW))?.expiresAt).toBe(NOW + 60_000);
  });

  it('rechaza crear un enlace sin token', async () => {
    const { roomId } = await createRoom();
    const response = await call(`/api/rooms/${roomId}/links`, json({ permission: 'read' }));
    expect(response.status).toBe(401);
  });

  it('rechaza crear un enlace con un token de solo lectura', async () => {
    const { roomId } = await createRoom();
    const readToken = await createToken(SECRET, { roomId, permission: 'read' });
    const response = await call(`/api/rooms/${roomId}/links`, {
      ...json({ permission: 'write' }),
      headers: { Authorization: `Bearer ${readToken}` },
    });
    expect(response.status).toBe(403);
  });

  it('rechaza un token de otra sala, vencido o falso', async () => {
    const mine = await createRoom();
    const other = await createRoom();
    const expired = await createToken(SECRET, {
      roomId: mine.roomId,
      permission: 'write',
      expiresAt: NOW - 1,
    });
    for (const token of [other.token, expired, 'v1.a.b', 'basura']) {
      const response = await call(`/api/rooms/${mine.roomId}/links`, {
        ...json({ permission: 'read' }),
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(response.status).toBe(401);
    }
  });

  it('valida el cuerpo y los métodos', async () => {
    const { roomId, token } = await createRoom();
    const headers = { Authorization: `Bearer ${token}` };
    const post = (body: string) =>
      call(`/api/rooms/${roomId}/links`, { method: 'POST', headers, body });
    expect((await post('no es json')).status).toBe(400);
    expect((await post('[]')).status).toBe(400);
    expect((await post('{"permission":"admin"}')).status).toBe(400);
    expect((await post('{"permission":"read","expiresInSeconds":-1}')).status).toBe(400);
    expect((await post(JSON.stringify({ permission: 'read', pad: 'x'.repeat(5000) }))).status).toBe(
      400,
    );
    expect((await call('/api/rooms')).status).toBe(405);
    expect((await call(`/api/rooms/${roomId}/links`, { headers })).status).toBe(405);
    expect((await call('/api/rooms/%E0%A4%A/links', { method: 'POST' })).status).toBe(400);
    expect((await call('/api/rooms/a.b/links', { method: 'POST' })).status).toBe(400);
    expect((await call('/api/nada')).status).toBe(404);
  });

  it('responde CORS: abierto por defecto y con el origen configurado', async () => {
    const open = await call('/health');
    expect(open.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const preflight = await call('/api/rooms', { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');

    handle = createHttpHandler({ secret: SECRET, allowedOrigin: 'https://editor.ejemplo.com' });
    const strict = await call('/api/rooms', { method: 'POST' });
    expect(strict.headers.get('Access-Control-Allow-Origin')).toBe('https://editor.ejemplo.com');
    expect(strict.headers.get('Vary')).toBe('Origin');
  });
});
