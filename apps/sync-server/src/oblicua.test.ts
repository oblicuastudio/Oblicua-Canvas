import { describe, expect, it } from 'vitest';
import { createHttpHandler } from './http.ts';
import { isOblicuaFileUrl } from './oblicua.ts';

const KEY = 'Bearer obl_abcdefghij1234';
const SIGNED = 'https://abcd.supabase.co/storage/v1/object/sign/resultados/x.png?token=t';

function setup() {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    if (String(input).startsWith('https://oblicua.test')) {
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: { content: [{ type: 'text', text: '{"disponibles":120}' }] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(new Uint8Array([137, 80, 78, 71]), {
      status: 200,
      headers: { 'Content-Type': 'image/png' },
    });
  }) as typeof fetch;
  const handle = createHttpHandler({
    secret: 's',
    oblicua: { url: 'https://oblicua.test/api/mcp', fetch: fetcher },
  });
  const send = async (path: string, init: RequestInit = {}) =>
    (await handle(new Request(`http://servidor${path}`, init))) as Response;
  const rpc = (name: string, headers: Record<string, string> = { Authorization: KEY }) =>
    send('/api/oblicua', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: {} },
      }),
    });
  return { calls, send, rpc };
}

describe('puente con OBLICUA AI', () => {
  it('reenvía una herramienta permitida con la clave, sin tocar la respuesta', async () => {
    const { calls, rpc } = setup();
    const response = await rpc('oblicua_saldo');
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toMatchObject({
      result: { content: [{ text: '{"disponibles":120}' }] },
    });
    expect(calls).toHaveLength(1);
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(calls[0]?.url).toBe('https://oblicua.test/api/mcp');
    expect(headers.Authorization).toBe(KEY);
    expect(headers.Accept).toContain('text/event-stream');
  });

  it('rechaza sin clave, herramientas no habilitadas y otros métodos', async () => {
    const { calls, rpc, send } = setup();
    expect((await rpc('oblicua_saldo', {})).status).toBe(401);
    expect((await rpc('oblicua_saldo', { Authorization: 'Bearer otra' })).status).toBe(401);
    expect((await rpc('oblicua_generar_video')).status).toBe(403);
    const list = await send('/api/oblicua', {
      method: 'POST',
      headers: { Authorization: KEY },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(list.status).toBe(400);
    expect((await send('/api/oblicua', { headers: { Authorization: KEY } })).status).toBe(405);
    expect(calls).toHaveLength(0);
  });

  it('descarga solo resultados firmados de OBLICUA', async () => {
    const { calls, send } = setup();
    const ok = await send(`/api/oblicua/archivo?url=${encodeURIComponent(SIGNED)}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
    const bad = await send(
      `/api/oblicua/archivo?url=${encodeURIComponent('https://ejemplo.com/x.png')}`,
    );
    expect(bad.status).toBe(400);
    expect(calls).toHaveLength(1);
  });

  it('reconoce las URLs firmadas del almacenamiento', () => {
    expect(isOblicuaFileUrl(SIGNED)).toBe(true);
    expect(isOblicuaFileUrl('http://abcd.supabase.co/storage/v1/object/sign/x?token=t')).toBe(
      false,
    );
    expect(
      isOblicuaFileUrl('https://abcd.supabase.co.evil.com/storage/v1/object/sign/x?token=t'),
    ).toBe(false);
    expect(isOblicuaFileUrl('https://abcd.supabase.co/storage/v1/object/public/x')).toBe(false);
    expect(isOblicuaFileUrl('https://abcd.supabase.co:8443/storage/v1/object/sign/x?token=t')).toBe(
      false,
    );
    expect(isOblicuaFileUrl('no es una url')).toBe(false);
  });
});
