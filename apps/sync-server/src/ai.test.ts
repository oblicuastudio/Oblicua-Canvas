import { describe, expect, it } from 'vitest';
import { MemoryAccountStore, MemoryUserStore } from './accounts.ts';
import { type AiOptions, type AiRunner, IMAGE_MODEL, TEXT_MODEL } from './ai.ts';
import { AI_LIMITS, MemoryQuotaStorage, StoredAiQuota } from './ai-quota.ts';
import { createHttpHandler } from './http.ts';
import { createSession } from './sessions.ts';

const SECRET = 'x'.repeat(32);
const NOON = Date.UTC(2026, 11, 15, 12);

/** Un modelo simulado: pone en mayúsculas los textos y deja pasar las imágenes. */
function fakeRunner(text?: () => unknown) {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const runner: AiRunner = {
    async run(model, input) {
      calls.push({ model, input });
      if (model === IMAGE_MODEL) return { image: btoa('jpg'), usage: { neurons: 172.8 } };
      if (text) return text();
      const messages = input.messages as { content: string }[];
      const user = JSON.parse(messages[1]?.content ?? '{}') as Record<string, string>;
      const content =
        user.pedido === undefined
          ? Object.fromEntries(
              Object.entries(user).map(([key, value]) => [key, value.toUpperCase()]),
            )
          : { permitido: user.pedido !== 'algo prohibido', prompt: 'an empanada' };
      return {
        choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }],
        usage: { neurons: 4 },
      };
    },
  };
  return { runner, calls };
}

async function setup(runner: AiRunner, extra: Partial<AiOptions> = {}) {
  const storage = new MemoryQuotaStorage();
  const clock = { now: NOON };
  const api = createHttpHandler({
    secret: SECRET,
    now: () => clock.now,
    accounts: { store: new MemoryAccountStore(), users: new MemoryUserStore() },
    ai: { runner, quota: new StoredAiQuota(storage), ...extra },
  });
  const tokenOf = async (id: string) =>
    (await createSession(SECRET, { id, email: `${id}@x.test` }, NOON)).token;
  const call = async (path: string, token: string | undefined, body?: unknown) => {
    const response = await api(
      new Request(`http://servidor.test${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    if (!response) throw new Error('sin respuesta');
    return response;
  };
  return { call, storage, clock, ana: await tokenOf('ana-00000001'), tokenOf };
}

const fix = { accion: 'corregir', textos: ['hola', 'chau'] };
const TODAY = 'cupo:2026-12-15:app';

describe('IA gratis', () => {
  it('pide cuenta, y sin modelos o apagada no llama a nadie', async () => {
    const { runner, calls } = fakeRunner();
    const { call } = await setup(runner);
    expect((await call('/api/ia/textos', undefined, fix)).status).toBe(401);
    const off = await setup(runner, { off: true });
    expect((await off.call('/api/ia/textos', off.ana, fix)).status).toBe(503);
    expect(calls).toHaveLength(0);
    const none = createHttpHandler({ secret: SECRET });
    expect((await none(new Request('http://s.test/api/ia')))?.status).toBe(501);
  });

  it('corrige textos y descuenta el consumo real', async () => {
    const { runner, calls } = fakeRunner();
    const { call, ana, storage } = await setup(runner);
    const response = await call('/api/ia/textos', ana, fix);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      textos: ['HOLA', 'CHAU'],
      cupo: { texto: { tope: 20, quedan: 19 }, imagen: { quedan: 3 } },
      renueva: Date.UTC(2026, 11, 16),
    });
    expect(calls[0]?.model).toBe(TEXT_MODEL);
    expect(storage.values.get(TODAY)).toEqual({ texto: 4, imagen: 0, captura: 0 });
  });

  it('nombrar capas usa sus propias reglas y el mismo cupo', async () => {
    const { runner, calls } = fakeRunner();
    const { call, ana } = await setup(runner);
    const textos = ['frame; 90x32; contains text "Comprar"'];
    const response = await call('/api/ia/textos', ana, { accion: 'nombrar-es', textos });
    expect(await response.json()).toMatchObject({ cupo: { texto: { quedan: 19 } } });
    const messages = calls[0]?.input.messages as { content: string }[];
    expect(messages[0]?.content).toContain('a layer name in Spanish');
    expect(calls[0]?.input.max_completion_tokens).toBe(124);
  });

  it('manda una sola vez los textos repetidos y los devuelve todos en orden', async () => {
    const { runner, calls } = fakeRunner();
    const { call, ana } = await setup(runner);
    const textos = ['comprar', 'ver', 'comprar'];
    const response = await call('/api/ia/textos', ana, { accion: 'corregir', textos });
    expect(await response.json()).toMatchObject({ textos: ['COMPRAR', 'VER', 'COMPRAR'] });
    const messages = calls[0]?.input.messages as { content: string }[];
    expect(messages[1]?.content).toBe('{"1":"comprar","2":"ver"}');
  });

  it('el tope de la persona corta aunque los pedidos lleguen juntos, y se renueva', async () => {
    const { runner, calls } = fakeRunner();
    const { call, ana, clock, storage } = await setup(runner);
    const answers = await Promise.all(
      Array.from({ length: 8 }, () => call('/api/ia/imagen', ana, { prompt: 'una empanada' })),
    );
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(3);
    const blocked = answers.find((answer) => answer.status === 429);
    expect(await blocked?.json()).toMatchObject({ codigo: 'persona' });
    expect(calls.filter((item) => item.model === IMAGE_MODEL)).toHaveLength(3);
    clock.now += 24 * 60 * 60 * 1000;
    expect((await call('/api/ia/imagen', ana, { prompt: 'otra' })).status).toBe(200);
    expect([...storage.values.keys()].some((key) => key.includes('2026-12-15'))).toBe(false);
  });

  it('el tope de toda la app no se pasa, aunque haya mucha gente junta', async () => {
    const { runner } = fakeRunner();
    const { call, tokenOf, storage } = await setup(runner);
    const tokens = await Promise.all(
      Array.from({ length: 40 }, (_, i) => tokenOf(`persona-${1000 + i}`)),
    );
    const answers = await Promise.all(
      tokens.map((token) => call('/api/ia/imagen', token, { prompt: 'una empanada' })),
    );
    const done = answers.filter((answer) => answer.status === 200).length;
    expect(done).toBeGreaterThan(15);
    expect(done).toBeLessThan(40);
    const blocked = answers.find((answer) => answer.status === 429);
    expect(await blocked?.json()).toMatchObject({ codigo: 'app' });
    const used = storage.values.get(TODAY) as { imagen: number };
    expect(used.imagen).toBeLessThanOrEqual(AI_LIMITS.imagen.app);
  });

  it('si el modelo falla no le cuenta a la persona, pero sí a la app', async () => {
    const { runner } = fakeRunner(() => ({
      choices: [{ message: { content: '{"1":"una sola"}' } }],
      usage: { neurons: 6 },
    }));
    const { call, ana, storage } = await setup(runner);
    expect((await call('/api/ia/textos', ana, fix)).status).toBe(502);
    const status = (await (await call('/api/ia', ana)).json()) as { cupo: { texto: unknown } };
    expect(status.cupo.texto).toEqual({ tope: 20, quedan: 20 });
    expect(storage.values.get(TODAY)).toEqual({ texto: 6, imagen: 0, captura: 0 });
  });

  it('un modelo que no contesta se corta y se cuenta lo peor', async () => {
    const stuck: AiRunner = { run: () => new Promise(() => undefined) };
    const { call, ana, storage } = await setup(stuck, { timeoutMs: 10 });
    expect((await call('/api/ia/textos', ana, fix)).status).toBe(502);
    expect((storage.values.get(TODAY) as { texto: number }).texto).toBeGreaterThan(4);
  });

  it('no genera lo que no está permitido, y eso sí cuenta', async () => {
    const { runner, calls } = fakeRunner();
    const { call, ana } = await setup(runner);
    expect((await call('/api/ia/imagen', ana, { prompt: 'algo prohibido' })).status).toBe(422);
    expect(calls.some((item) => item.model === IMAGE_MODEL)).toBe(false);
    const status = (await (await call('/api/ia', ana)).json()) as {
      cupo: { imagen: { quedan: number } };
    };
    expect(status.cupo.imagen.quedan).toBe(2);
  });

  it('rechaza pedidos inválidos sin gastar', async () => {
    const { runner, calls } = fakeRunner();
    const { call, ana } = await setup(runner);
    for (const body of [
      { accion: 'otra', textos: ['a'] },
      { accion: 'corregir', textos: [] },
      { accion: 'corregir', textos: ['a'.repeat(9000)] },
      { accion: 'corregir', textos: Array.from({ length: 61 }, () => 'a') },
    ]) {
      expect((await call('/api/ia/textos', ana, body)).status).toBe(400);
    }
    expect((await call('/api/ia/imagen', ana, { prompt: ' ' })).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
