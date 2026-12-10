import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts.ts';
import { FileAccountStore } from './accounts-file.ts';
import { clearKeyCache, createSupabaseVerifier } from './auth.ts';
import { createHttpHandler } from './http.ts';
import { createToken } from './tokens.ts';

const PROJECT = 'https://prueba.supabase.test';
const SECRET = 'x'.repeat(32);
const ANA = '11111111-2222-3333-4444-555555555555';
const BETO = '99999999-8888-7777-6666-555555555555';

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;

const encode = (value: unknown) =>
  btoa(typeof value === 'string' ? value : JSON.stringify(value))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

async function sessionToken(claims: Record<string, unknown>, kid = 'clave-1'): Promise<string> {
  const head = encode({ alg: 'ES256', kid, typ: 'JWT' });
  const body = encode({
    iss: `${PROJECT}/auth/v1`,
    aud: 'authenticated',
    role: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  });
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      new TextEncoder().encode(`${head}.${body}`),
    ),
  );
  return `${head}.${body}.${encode(String.fromCharCode(...signature))}`;
}

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  privateKey = pair.privateKey;
  publicJwk = {
    ...(await crypto.subtle.exportKey('jwk', pair.publicKey)),
    kid: 'clave-1',
  } as JsonWebKey;
});

afterEach(() => clearKeyCache());

describe('verificar la sesión de OBLICUA', () => {
  it('acepta un token del proyecto y rechaza vencidos, de otro proyecto o alterados', async () => {
    const verify = createSupabaseVerifier({ url: PROJECT, keys: [publicJwk] });
    expect(await verify(await sessionToken({ sub: ANA, email: 'ana@oblicua.test' }))).toEqual({
      id: ANA,
      email: 'ana@oblicua.test',
    });
    expect(await verify(await sessionToken({ sub: ANA, exp: 1 }))).toBeNull();
    expect(
      await verify(await sessionToken({ sub: ANA, iss: 'https://otro.test/auth/v1' })),
    ).toBeNull();
    expect(await verify(await sessionToken({ sub: ANA, role: 'anon' }))).toBeNull();
    expect(await verify(await sessionToken({ sub: ANA }, 'otra-clave'))).toBeNull();
    const token = await sessionToken({ sub: ANA });
    const [head, , signature] = token.split('.');
    expect(await verify(`${head}.${encode({ sub: BETO })}.${signature}`)).toBeNull();
    expect(await verify('no-es-un-jwt')).toBeNull();
  });

  it('baja las claves públicas del proyecto y las guarda', async () => {
    let calls = 0;
    const fetchKeys = (async (input: RequestInfo | URL) => {
      calls += 1;
      expect(String(input)).toBe(`${PROJECT}/auth/v1/.well-known/jwks.json`);
      return Response.json({ keys: [publicJwk] });
    }) as typeof fetch;
    const verify = createSupabaseVerifier({ url: PROJECT, fetch: fetchKeys });
    expect((await verify(await sessionToken({ sub: ANA })))?.id).toBe(ANA);
    expect((await verify(await sessionToken({ sub: ANA })))?.id).toBe(ANA);
    expect(calls).toBe(1);
  });
});

describe('API de la cuenta', () => {
  const handler = () =>
    createHttpHandler({
      secret: SECRET,
      accounts: {
        store: new MemoryAccountStore(),
        verify: createSupabaseVerifier({ url: PROJECT, keys: [publicJwk] }),
      },
    });

  const call = async (
    api: ReturnType<typeof createHttpHandler>,
    method: string,
    path: string,
    user: string | undefined,
    body?: unknown,
  ) => {
    const headers: Record<string, string> = {};
    if (user) headers.Authorization = `Bearer ${await sessionToken({ sub: user })}`;
    const response = await api(
      new Request(`http://servidor.test${path}`, {
        method,
        headers,
        ...(body === undefined
          ? {}
          : {
              body:
                body instanceof Uint8Array
                  ? (body as Uint8Array<ArrayBuffer>)
                  : JSON.stringify(body),
            }),
      }),
    );
    if (!response) throw new Error('sin respuesta');
    return response;
  };

  it('pide iniciar sesión, y sin cuentas responde 501', async () => {
    expect((await call(handler(), 'GET', '/api/cuenta/archivos', undefined)).status).toBe(401);
    const plain = createHttpHandler({ secret: SECRET });
    expect((await call(plain, 'GET', '/api/cuenta/archivos', ANA)).status).toBe(501);
  });

  it('crea, lista, renombra y quita archivos, cada cuenta los suyos', async () => {
    const api = handler();
    const created = await call(api, 'POST', '/api/cuenta/archivos', ANA, { name: 'Landing' });
    expect(created.status).toBe(201);
    const { roomId, token } = (await created.json()) as { roomId: string; token: string };
    expect(token.startsWith('v1.')).toBe(true);

    await call(api, 'PATCH', `/api/cuenta/archivos/${roomId}`, ANA, {
      name: 'Landing final',
      updatedAt: 1_000,
    });
    const listed = (await (await call(api, 'GET', '/api/cuenta/archivos', ANA)).json()) as {
      archivos: { roomId: string; name: string; updatedAt: number; token: string }[];
    };
    expect(listed.archivos).toHaveLength(1);
    expect(listed.archivos[0]).toMatchObject({ roomId, name: 'Landing final', updatedAt: 1_000 });

    // Beto no ve ni toca los archivos de Ana.
    const others = (await (await call(api, 'GET', '/api/cuenta/archivos', BETO)).json()) as {
      archivos: unknown[];
    };
    expect(others.archivos).toEqual([]);
    expect(
      (await call(api, 'PATCH', `/api/cuenta/archivos/${roomId}`, BETO, { name: 'x' })).status,
    ).toBe(404);
    expect((await call(api, 'DELETE', `/api/cuenta/archivos/${roomId}`, BETO)).status).toBe(404);

    expect((await call(api, 'DELETE', `/api/cuenta/archivos/${roomId}`, ANA)).status).toBe(200);
    const empty = (await (await call(api, 'GET', '/api/cuenta/archivos', ANA)).json()) as {
      archivos: unknown[];
    };
    expect(empty.archivos).toEqual([]);
  });

  it('suma una sala existente solo con su enlace de edición', async () => {
    const api = handler();
    const roomId = 'sala-compartida';
    const read = await createToken(SECRET, { roomId, permission: 'read' });
    const write = await createToken(SECRET, { roomId, permission: 'write' });
    expect(
      (await call(api, 'POST', '/api/cuenta/archivos', ANA, { name: 'A', roomId, token: read }))
        .status,
    ).toBe(403);
    const added = await call(api, 'POST', '/api/cuenta/archivos', ANA, {
      name: 'A',
      roomId,
      token: write,
    });
    expect(added.status).toBe(201);
    // Sumarla de nuevo no la duplica.
    expect(
      (await call(api, 'POST', '/api/cuenta/archivos', ANA, { name: 'A', roomId, token: write }))
        .status,
    ).toBe(200);
  });

  it('guarda y devuelve la miniatura PNG', async () => {
    const api = handler();
    const { roomId } = (await (
      await call(api, 'POST', '/api/cuenta/archivos', ANA, { name: 'Con miniatura' })
    ).json()) as { roomId: string };
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const path = `/api/cuenta/archivos/${roomId}/miniatura`;
    expect((await call(api, 'PUT', path, ANA, new Uint8Array([1, 2, 3]))).status).toBe(400);
    expect((await call(api, 'PUT', path, ANA, png)).status).toBe(200);
    const got = await call(api, 'GET', path, ANA);
    expect(got.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png);
    expect((await call(api, 'GET', path, BETO)).status).toBe(404);
  });
});

describe('cuentas en disco', () => {
  it('guarda archivos y miniaturas de cada cuenta', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'oblicua-cuentas-'));
    try {
      const store = new FileAccountStore(dir);
      await Promise.all([
        store.put(ANA, { roomId: 'a', name: 'Uno', updatedAt: 1 }),
        store.put(ANA, { roomId: 'b', name: 'Dos', updatedAt: 2 }),
      ]);
      await store.setThumbnail(ANA, 'a', new Uint8Array([9, 9]));
      const again = new FileAccountStore(dir);
      expect((await again.list(ANA)).map((file) => file.name).sort()).toEqual(['Dos', 'Uno']);
      expect(await again.thumbnail(ANA, 'a')).toEqual(new Uint8Array([9, 9]));
      expect(await again.remove(ANA, 'a')).toBe(true);
      expect(await again.thumbnail(ANA, 'a')).toBeUndefined();
      expect(await again.list(BETO)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('importar páginas con cuenta (Cloudflare)', () => {
  it('pide la sesión antes de usar el navegador', async () => {
    let captured = 0;
    const api = createHttpHandler({
      secret: SECRET,
      accounts: {
        store: new MemoryAccountStore(),
        verify: createSupabaseVerifier({ url: PROJECT, keys: [publicJwk] }),
      },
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
    const post = async (headers: Record<string, string>) =>
      (await api(
        new Request('http://servidor.test/api/web/capturar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ url: 'https://a.test', width: 800 }),
        }),
      )) as Response;
    expect((await post({})).status).toBe(401);
    expect(captured).toBe(0);
    const ok = await post({ Authorization: `Bearer ${await sessionToken({ sub: ANA })}` });
    expect(ok.status).toBe(200);
    expect(captured).toBe(1);
  });
});
