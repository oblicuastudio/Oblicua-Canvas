import { describe, expect, it } from 'vitest';
import { bridgeUrl, isKeyShaped, OblicuaClient, OblicuaError } from './oblicua';

type Reply = { status?: number; body: unknown } | Error;

function client(replies: Reply[]) {
  const sent: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), ...(init ? { init } : {}) });
    const reply = replies.shift();
    if (!reply) throw new Error('sin respuesta');
    if (reply instanceof Error) throw reply;
    const body = reply.body instanceof Blob ? reply.body : JSON.stringify(reply.body);
    return new Response(body, { status: reply.status ?? 200 });
  }) as typeof fetch;
  return {
    sent,
    api: new OblicuaClient({
      key: ' obl_clave12345 ',
      url: 'http://s/api/oblicua',
      fetch: fetcher,
    }),
  };
}

const ok = (data: unknown) => ({
  body: {
    jsonrpc: '2.0',
    id: 1,
    result: { content: [{ type: 'text', text: JSON.stringify(data) }] },
  },
});

describe('cliente de OBLICUA AI', () => {
  it('arma la dirección del puente a partir del servidor de sync', () => {
    expect(bridgeUrl('ws://localhost:8787')).toBe('http://localhost:8787/api/oblicua');
    expect(bridgeUrl('wss://sync.oblicua.app/')).toBe('https://sync.oblicua.app/api/oblicua');
  });

  it('llama herramientas con la clave y lee su JSON', async () => {
    const { sent, api } = client([ok({ disponibles: 120 })]);
    await expect(api.balance()).resolves.toEqual({ disponibles: 120 });
    const init = sent[0]?.init as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer obl_clave12345');
    expect(JSON.parse(String(init.body))).toMatchObject({
      method: 'tools/call',
      params: { name: 'oblicua_saldo', arguments: {} },
    });
  });

  it('separa el modelo de los ajustes al estimar', async () => {
    const { sent, api } = client([ok({ creditos: 7, modelo: 'Seedream' })]);
    await api.estimate({ prompt: 'mate', formato: '1:1', variantes: 1, modelo: 'seedream' });
    expect(JSON.parse(String(sent[0]?.init?.body)).params.arguments).toEqual({
      estudio: 'imagen',
      ajustes: { prompt: 'mate', formato: '1:1', variantes: 1 },
      modelo: 'seedream',
    });
  });

  it('convierte los errores en OblicuaError', async () => {
    const { api } = client([
      { status: 401, body: { error: 'Falta la clave' } },
      {
        body: {
          jsonrpc: '2.0',
          id: 2,
          result: { isError: true, content: [{ type: 'text', text: 'Cuesta 60 créditos' }] },
        },
      },
      new TypeError('red'),
    ]);
    await expect(api.balance()).rejects.toMatchObject({ status: 401, message: 'Falta la clave' });
    await expect(api.balance()).rejects.toThrow('Cuesta 60 créditos');
    await expect(api.balance()).rejects.toBeInstanceOf(OblicuaError);
  });

  it('espera a que el trabajo termine', async () => {
    const { api } = client([
      ok({ id: 'j', estado: 'generando', progreso: '40%' }),
      ok({ id: 'j', estado: 'completado', resultados: [] }),
    ]);
    const seen: string[] = [];
    const job = await api.waitFor('j', (j) => seen.push(j.estado));
    expect(job.estado).toBe('completado');
    expect(seen).toEqual(['generando', 'completado']);
  });

  it('baja directo o, si no se puede, por el servidor', async () => {
    const png = new Blob([new Uint8Array([1, 2])], { type: 'image/png' });
    const { sent, api } = client([new TypeError('cors'), { body: png }]);
    const blob = await api.download({ indice: 0, url: 'https://x.supabase.co/a?token=t' });
    expect(blob.size).toBe(2);
    expect(sent[1]?.url).toBe(
      'http://s/api/oblicua/archivo?url=https%3A%2F%2Fx.supabase.co%2Fa%3Ftoken%3Dt',
    );
  });

  it('reconoce la forma de una clave', () => {
    expect(isKeyShaped('obl_abcdefgh123')).toBe(true);
    expect(isKeyShaped('sk-otra')).toBe(false);
  });
});
