import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore, MemoryUserStore } from './accounts.ts';
import { FileAccountStore, FileUserStore } from './accounts-file.ts';
import { createHttpHandler } from './http.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { createSession, createSessionVerifier } from './sessions.ts';
import { createToken } from './tokens.ts';

const SECRET = 'x'.repeat(32);

type Handler = ReturnType<typeof createHttpHandler>;

const handler = (now?: () => number): Handler =>
  createHttpHandler({
    secret: SECRET,
    ...(now ? { now } : {}),
    accounts: { store: new MemoryAccountStore(), users: new MemoryUserStore() },
  });

async function call(
  api: Handler,
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await api(
    new Request(`http://servidor.test${path}`, {
      method,
      headers,
      ...(body === undefined
        ? {}
        : {
            body:
              body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
          }),
    }),
  );
  if (!response) throw new Error('sin respuesta');
  return response;
}

async function register(api: Handler, email: string, password = 'una-clave-larga') {
  const response = await call(api, 'POST', '/api/cuenta/registro', undefined, {
    email,
    password,
    name: 'Ana',
  });
  return { response, body: (await response.json()) as { token: string; cuenta: { id: string } } };
}

describe('contraseñas y sesiones', () => {
  it('deriva la contraseña con sal y la verifica', async () => {
    const stored = await hashPassword('secreto-largo');
    expect(stored.hash).not.toContain('secreto');
    expect(await verifyPassword('secreto-largo', stored)).toBe(true);
    expect(await verifyPassword('otro', stored)).toBe(false);
    expect((await hashPassword('secreto-largo')).salt).not.toBe(stored.salt);
  });

  it('firma sesiones que vencen y no acepta las alteradas', async () => {
    const user = { id: 'cuenta-de-prueba-1', email: 'ana@prueba.test', name: 'Ana' };
    const { token } = await createSession(SECRET, user, 1_000);
    expect(await createSessionVerifier(SECRET, () => 2_000)(token)).toEqual(user);
    expect(await createSessionVerifier(SECRET, () => 1e15)(token)).toBeNull();
    expect(await createSessionVerifier('otro-secreto'.repeat(3), () => 2_000)(token)).toBeNull();
    // Un token de enlace no sirve como sesión.
    const link = await createToken(SECRET, { roomId: 'sala', permission: 'write' });
    expect(await createSessionVerifier(SECRET)(link)).toBeNull();
  });
});

describe('crear cuenta y entrar', () => {
  it('crea la cuenta, no repite el mail y entra con la contraseña', async () => {
    const api = handler();
    const first = await register(api, 'Ana@Prueba.test');
    expect(first.response.status).toBe(201);
    expect(first.body.token.startsWith('s1.')).toBe(true);
    expect((await register(api, 'ana@prueba.test ')).response.status).toBe(409);

    const ok = await call(api, 'POST', '/api/cuenta/entrar', undefined, {
      email: 'ANA@prueba.test',
      password: 'una-clave-larga',
    });
    expect(ok.status).toBe(200);
    const { token, cuenta } = (await ok.json()) as { token: string; cuenta: { id: string } };
    expect(cuenta.id).toBe(first.body.cuenta.id);
    const me = await call(api, 'GET', '/api/cuenta', token);
    expect(await me.json()).toMatchObject({ email: 'ana@prueba.test', name: 'Ana' });

    const bad = await call(api, 'POST', '/api/cuenta/entrar', undefined, {
      email: 'ana@prueba.test',
      password: 'otra-clave',
    });
    expect(bad.status).toBe(401);
    const nobody = await call(api, 'POST', '/api/cuenta/entrar', undefined, {
      email: 'nadie@prueba.test',
      password: 'una-clave-larga',
    });
    expect(nobody.status).toBe(401);
  });

  it('pide un mail válido y una contraseña de 8 caracteres', async () => {
    const api = handler();
    expect((await register(api, 'no-es-mail')).response.status).toBe(400);
    expect((await register(api, 'ana@prueba.test', 'corta')).response.status).toBe(400);
  });

  it('bloquea un rato después de muchos intentos fallidos', async () => {
    let now = 1_000_000;
    const api = handler(() => now);
    await register(api, 'ana@prueba.test');
    const attempt = (password: string) =>
      call(api, 'POST', '/api/cuenta/entrar', undefined, { email: 'ana@prueba.test', password });
    for (let i = 0; i < 8; i++) expect((await attempt('mal')).status).toBe(401);
    expect((await attempt('una-clave-larga')).status).toBe(429);
    now += 16 * 60 * 1000;
    expect((await attempt('una-clave-larga')).status).toBe(200);
  });
});

describe('archivos de la cuenta', () => {
  it('pide la sesión, y sin cuentas responde 501', async () => {
    expect((await call(handler(), 'GET', '/api/cuenta/archivos')).status).toBe(401);
    const plain = createHttpHandler({ secret: SECRET });
    expect((await call(plain, 'GET', '/api/cuenta/archivos', 'x')).status).toBe(501);
  });

  it('crea, lista, renombra y quita archivos, cada cuenta los suyos', async () => {
    const api = handler();
    const ana = (await register(api, 'ana@prueba.test')).body.token;
    const beto = (await register(api, 'beto@prueba.test')).body.token;
    const created = await call(api, 'POST', '/api/cuenta/archivos', ana, { name: 'Landing' });
    expect(created.status).toBe(201);
    const { roomId } = (await created.json()) as { roomId: string };

    await call(api, 'PATCH', `/api/cuenta/archivos/${roomId}`, ana, {
      name: 'Landing final',
      updatedAt: 1_000,
    });
    const listed = (await (await call(api, 'GET', '/api/cuenta/archivos', ana)).json()) as {
      archivos: { roomId: string; name: string; token: string }[];
    };
    expect(listed.archivos).toHaveLength(1);
    expect(listed.archivos[0]).toMatchObject({ roomId, name: 'Landing final' });

    const others = (await (await call(api, 'GET', '/api/cuenta/archivos', beto)).json()) as {
      archivos: unknown[];
    };
    expect(others.archivos).toEqual([]);
    expect(
      (await call(api, 'PATCH', `/api/cuenta/archivos/${roomId}`, beto, { name: 'x' })).status,
    ).toBe(404);
    expect((await call(api, 'DELETE', `/api/cuenta/archivos/${roomId}`, beto)).status).toBe(404);
    expect((await call(api, 'DELETE', `/api/cuenta/archivos/${roomId}`, ana)).status).toBe(200);
  });

  it('suma una sala existente solo con su enlace de edición', async () => {
    const api = handler();
    const ana = (await register(api, 'ana@prueba.test')).body.token;
    const roomId = 'sala-compartida';
    const read = await createToken(SECRET, { roomId, permission: 'read' });
    const write = await createToken(SECRET, { roomId, permission: 'write' });
    const add = (token: string) =>
      call(api, 'POST', '/api/cuenta/archivos', ana, { name: 'A', roomId, token });
    expect((await add(read)).status).toBe(403);
    expect((await add(write)).status).toBe(201);
    expect((await add(write)).status).toBe(200);
  });

  it('guarda la miniatura PNG, y sin miniatura responde 204', async () => {
    const api = handler();
    const ana = (await register(api, 'ana@prueba.test')).body.token;
    const { roomId } = (await (
      await call(api, 'POST', '/api/cuenta/archivos', ana, { name: 'Con miniatura' })
    ).json()) as { roomId: string };
    const path = `/api/cuenta/archivos/${roomId}/miniatura`;
    expect((await call(api, 'GET', path, ana)).status).toBe(204);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    expect((await call(api, 'PUT', path, ana, new Uint8Array([1, 2, 3]))).status).toBe(400);
    expect((await call(api, 'PUT', path, ana, png)).status).toBe(200);
    const got = await call(api, 'GET', path, ana);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png);
  });
});

describe('organizar el Inicio con la cuenta', () => {
  it('marca favoritos, manda a la papelera y mueve a un proyecto', async () => {
    const api = handler();
    const ana = (await register(api, 'ana@prueba.test')).body.token;
    const { roomId } = (await (
      await call(api, 'POST', '/api/cuenta/archivos', ana, { name: 'Landing' })
    ).json()) as { roomId: string };
    const patch = (body: unknown) =>
      call(api, 'PATCH', `/api/cuenta/archivos/${roomId}`, ana, body);
    const listed = async () =>
      (
        (await (await call(api, 'GET', '/api/cuenta/archivos', ana)).json()) as {
          archivos: Record<string, unknown>[];
        }
      ).archivos[0];

    expect((await patch({ favorite: true, trashedAt: 5_000, project: 'p-1' })).status).toBe(200);
    expect(await listed()).toMatchObject({ favorite: true, trashedAt: 5_000, project: 'p-1' });
    // Renombrar o volver a sumar el archivo no borra esos datos.
    await patch({ name: 'Landing 2' });
    expect(await listed()).toMatchObject({ name: 'Landing 2', favorite: true, project: 'p-1' });

    expect((await patch({ favorite: false, trashedAt: null, project: null })).status).toBe(200);
    const after = await listed();
    expect(after?.favorite).toBeUndefined();
    expect(after?.trashedAt).toBeUndefined();
    expect(after?.project).toBeUndefined();

    expect((await patch({ project: '../x' })).status).toBe(400);
    expect((await patch({ trashedAt: 'ayer' })).status).toBe(400);
  });

  it('guarda la lista de proyectos de cada cuenta', async () => {
    const api = handler();
    const ana = (await register(api, 'ana@prueba.test')).body.token;
    const beto = (await register(api, 'beto@prueba.test')).body.token;
    const path = '/api/cuenta/proyectos';
    expect(await (await call(api, 'GET', path, ana)).json()).toEqual({ proyectos: [] });
    const proyectos = [
      { id: 'p-1', name: '  Clientes  ', createdAt: 1_000 },
      { id: 'p-2', name: 'Personal', createdAt: 2_000, pinned: false },
    ];
    expect((await call(api, 'PUT', path, ana, { proyectos })).status).toBe(200);
    expect(await (await call(api, 'GET', path, ana)).json()).toEqual({
      proyectos: [
        { id: 'p-1', name: 'Clientes', createdAt: 1_000 },
        { id: 'p-2', name: 'Personal', createdAt: 2_000, pinned: false },
      ],
    });
    expect(await (await call(api, 'GET', path, beto)).json()).toEqual({ proyectos: [] });
    const twice = [proyectos[0], proyectos[0]];
    expect((await call(api, 'PUT', path, ana, { proyectos: twice })).status).toBe(400);
    expect((await call(api, 'PUT', path, ana, { proyectos: [{ id: 'p-3' }] })).status).toBe(400);
    expect((await call(api, 'GET', path)).status).toBe(401);
  });
});

describe('importar páginas con cuenta (Cloudflare)', () => {
  it('pide la sesión antes de usar el navegador', async () => {
    let captured = 0;
    const api = createHttpHandler({
      secret: SECRET,
      accounts: { store: new MemoryAccountStore(), users: new MemoryUserStore() },
      webCaptureNeedsAccount: true,
      webCapture: async () => {
        captured += 1;
        return {
          url: 'https://a.test/',
          title: 'A',
          width: 800,
          height: 600,
          background: null,
          nodes: [],
          images: [],
        };
      },
    });
    const post = (token?: string) =>
      call(api, 'POST', '/api/web/capturar', token, { url: 'https://a.test', width: 800 });
    expect((await post()).status).toBe(401);
    expect(captured).toBe(0);
    const token = (await register(api, 'ana@prueba.test')).body.token;
    expect((await post(token)).status).toBe(200);
    expect(captured).toBe(1);
  });
});

describe('en disco', () => {
  it('guarda cuentas, archivos, miniaturas y proyectos', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'oblicua-cuentas-'));
    const id = '11111111-2222-3333-4444-555555555555';
    try {
      const users = new FileUserStore(join(dir, 'usuarios'));
      const user = {
        id,
        email: 'ana@prueba.test',
        name: 'Ana',
        password: await hashPassword('una-clave-larga'),
        createdAt: 1,
      };
      expect(await users.create(user)).toBe(true);
      expect(await users.create(user)).toBe(false);
      expect((await new FileUserStore(join(dir, 'usuarios')).find('ANA@prueba.test'))?.id).toBe(id);

      const store = new FileAccountStore(join(dir, 'cuentas'));
      await Promise.all([
        store.put(id, { roomId: 'a', name: 'Uno', updatedAt: 1 }),
        store.put(id, { roomId: 'b', name: 'Dos', updatedAt: 2 }),
      ]);
      await store.setThumbnail(id, 'a', new Uint8Array([9, 9]));
      const again = new FileAccountStore(join(dir, 'cuentas'));
      expect((await again.list(id)).map((file) => file.name).sort()).toEqual(['Dos', 'Uno']);
      expect(await again.thumbnail(id, 'a')).toEqual(new Uint8Array([9, 9]));
      expect(await again.remove(id, 'a')).toBe(true);
      expect(await again.thumbnail(id, 'a')).toBeUndefined();
      await store.setProjects(id, [{ id: 'p-1', name: 'Clientes', createdAt: 3 }]);
      expect(await again.projects(id)).toEqual([{ id: 'p-1', name: 'Clientes', createdAt: 3 }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
