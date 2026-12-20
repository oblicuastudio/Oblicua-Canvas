import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore, MemoryUserStore } from './accounts.ts';
import { FileAccountStore } from './accounts-file.ts';
import { createHttpHandler } from './http.ts';
import {
  changeInbox,
  changeRoom,
  EMPTY_INBOX,
  EMPTY_ROOM,
  MAX_NOTICES,
  MAX_SENT_PER_HOUR,
  type Notice,
  recipients,
} from './notices.ts';

const SECRET = 'x'.repeat(32);

function setup() {
  let time = 1_000_000;
  const store = new MemoryAccountStore();
  const api = createHttpHandler({
    secret: SECRET,
    now: () => time,
    accounts: { store, users: new MemoryUserStore() },
  });
  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const response = await api(
      new Request(`http://servidor.test${path}`, {
        method,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    if (!response) throw new Error('sin respuesta');
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const person = async (name: string) => {
    const { body } = await call('POST', '/api/cuenta/registro', undefined, {
      email: `${name.toLowerCase()}@prueba.test`,
      password: 'una-clave-larga',
      name,
    });
    return { token: body.token as string, id: (body.cuenta as { id: string }).id };
  };
  const inbox = async (token: string) =>
    (await call('GET', '/api/cuenta/avisos', token)).body as { avisos: Notice[]; sinLeer: number };
  return {
    store,
    call,
    person,
    inbox,
    later: (ms: number) => {
      time += ms;
    },
  };
}

describe('a quién avisar', () => {
  const room = {
    members: [
      { id: 'ana', name: 'Ana' },
      { id: 'beto', name: 'Beto' },
      { id: 'caro', name: 'Caro' },
    ],
    threads: { h1: ['ana', 'beto'] },
  };

  it('un hilo nuevo, a todos menos quien escribe; una respuesta, a quienes escribieron', () => {
    const fresh = recipients(room, { from: 'ana', threadId: 'h2', isNew: true, mentions: [] });
    expect([...fresh]).toEqual([
      ['beto', 'comentario'],
      ['caro', 'comentario'],
    ]);
    const reply = recipients(room, { from: 'beto', threadId: 'h1', isNew: false, mentions: [] });
    expect([...reply]).toEqual([['ana', 'respuesta']]);
  });

  it('una mención gana, y solo vale para quien tiene el archivo', () => {
    const to = recipients(room, {
      from: 'beto',
      threadId: 'h1',
      isNew: false,
      mentions: ['caro', 'ana', 'desconocido', 'beto'],
    });
    expect(Object.fromEntries(to)).toEqual({ ana: 'mencion', caro: 'mencion' });
  });

  it('la bandeja guarda los últimos, sin repetir, y marca leídos', () => {
    let inbox = EMPTY_INBOX;
    for (let i = 0; i < MAX_NOTICES + 5; i++) {
      inbox = changeInbox(inbox, {
        type: 'deliver',
        notice: {
          id: `n${i}`,
          kind: 'comentario',
          roomId: 's',
          threadId: 'h',
          fileName: 'A',
          from: 'Ana',
          excerpt: 'hola',
          createdAt: i,
        },
      });
    }
    expect(inbox.notices).toHaveLength(MAX_NOTICES);
    expect(inbox.notices[0]?.id).toBe(`n${MAX_NOTICES + 4}`);
    inbox = changeInbox(inbox, { type: 'read', ids: ['n10'] });
    expect(inbox.notices.filter((n) => n.read).map((n) => n.id)).toEqual(['n10']);
    inbox = changeInbox(inbox, { type: 'read' });
    expect(inbox.notices.every((n) => n.read)).toBe(true);
  });

  it('una sala recuerda a sus personas y a quienes escribieron en cada hilo', () => {
    let people = changeRoom(EMPTY_ROOM, { type: 'join', member: { id: 'ana', name: 'Ana' } });
    people = changeRoom(people, { type: 'join', member: { id: 'ana', name: 'Ana B.' } });
    people = changeRoom(people, { type: 'thread', threadId: 'h', userId: 'ana' });
    people = changeRoom(people, { type: 'thread', threadId: 'h', userId: 'ana' });
    expect(people).toEqual({ members: [{ id: 'ana', name: 'Ana B.' }], threads: { h: ['ana'] } });
    expect(changeRoom(people, { type: 'leave', userId: 'ana' }).members).toEqual([]);
  });
});

describe('avisos por la API', () => {
  it('avisa de hilos nuevos, respuestas y menciones a quienes tienen el archivo', async () => {
    const { call, person, inbox } = setup();
    const ana = await person('Ana');
    const beto = await person('Beto');
    const caro = await person('Caro');
    const created = await call('POST', '/api/cuenta/archivos', ana.token, { name: 'Landing' });
    const { roomId, token } = created.body as { roomId: string; token: string };
    // Beto suma el archivo con el enlace de edición; Caro todavía no lo tiene.
    await call('POST', '/api/cuenta/archivos', beto.token, { name: 'Landing', roomId, token });

    const post = (who: { token: string }, body: Record<string, unknown>) =>
      call('POST', '/api/cuenta/avisos/comentario', who.token, { roomId, ...body });
    expect(
      (await post(ana, { threadId: 'h1', nuevo: true, texto: '¿Achicamos   el título?' })).body,
    ).toEqual({ avisados: 1 });
    const forBeto = await inbox(beto.token);
    expect(forBeto.sinLeer).toBe(1);
    expect(forBeto.avisos[0]).toMatchObject({
      kind: 'comentario',
      roomId,
      threadId: 'h1',
      fileName: 'Landing',
      from: 'Ana',
      excerpt: '¿Achicamos el título?',
    });
    expect((await inbox(ana.token)).avisos).toEqual([]);

    // Responde Beto: le llega a Ana. Mencionar a Caro no sirve sin el archivo.
    await post(beto, { threadId: 'h1', texto: 'Sí', menciones: [caro.id] });
    expect((await inbox(ana.token)).avisos[0]).toMatchObject({ kind: 'respuesta', from: 'Beto' });
    expect((await inbox(caro.token)).avisos).toEqual([]);

    await call('POST', '/api/cuenta/archivos', caro.token, { name: 'Landing', roomId, token });
    await post(beto, { threadId: 'h1', texto: '@Caro mirá esto', menciones: [caro.id] });
    expect((await inbox(caro.token)).avisos[0]).toMatchObject({ kind: 'mencion' });
    // Ana ya escribió en el hilo: le llega como respuesta.
    expect((await inbox(ana.token)).avisos[0]).toMatchObject({ kind: 'respuesta' });

    // @ sugiere a las tres; quitar el archivo deja de avisar.
    const people = (await call('GET', `/api/cuenta/archivos/${roomId}/personas`, ana.token)).body;
    expect((people.personas as { name: string }[]).map((p) => p.name).sort()).toEqual([
      'Ana',
      'Beto',
      'Caro',
    ]);
    await call('DELETE', `/api/cuenta/archivos/${roomId}`, caro.token);
    expect((await post(ana, { threadId: 'h2', nuevo: true, texto: 'Otro' })).body).toEqual({
      avisados: 1,
    });
  });

  it('marca leídos y no deja avisar sobre archivos ajenos ni sin tope', async () => {
    const { call, person, inbox, later } = setup();
    const ana = await person('Ana');
    const beto = await person('Beto');
    const { roomId, token } = (await call('POST', '/api/cuenta/archivos', ana.token, { name: 'A' }))
      .body as { roomId: string; token: string };
    const post = (who: { token: string }, texto = 'hola') =>
      call('POST', '/api/cuenta/avisos/comentario', who.token, {
        roomId,
        threadId: 'h',
        nuevo: true,
        texto,
      });
    expect((await post(beto)).status).toBe(404);
    expect(
      (await call('POST', '/api/cuenta/avisos/comentario', ana.token, { roomId })).status,
    ).toBe(400);
    await call('POST', '/api/cuenta/archivos', beto.token, { name: 'A', roomId, token });
    await post(ana, 'uno');
    await post(ana, 'dos');
    const { avisos } = await inbox(beto.token);
    const read = await call('POST', '/api/cuenta/avisos/leidos', beto.token, {
      ids: [avisos[0]?.id],
    });
    expect(read.body).toEqual({ sinLeer: 1 });
    expect((await call('POST', '/api/cuenta/avisos/leidos', beto.token, {})).body).toEqual({
      sinLeer: 0,
    });

    for (let i = 2; i < MAX_SENT_PER_HOUR; i++) await post(ana);
    expect((await post(ana)).status).toBe(429);
    later(3_600_000);
    expect((await post(ana)).status).toBe(200);
  });

  it('anota en las salas los archivos que ya estaban antes de los avisos', async () => {
    const { call, person, inbox, store } = setup();
    const ana = await person('Ana');
    const beto = await person('Beto');
    const { roomId } = (await call('POST', '/api/cuenta/archivos', ana.token, { name: 'A' }))
      .body as { roomId: string };
    // Beto lo tenía de antes: está en su lista, pero la sala no lo conoce.
    await store.put(beto.id, { roomId, name: 'A', updatedAt: 1 });
    expect((await store.room(roomId)).members.map((m) => m.id)).toEqual([ana.id]);
    await inbox(beto.token);
    expect((await store.room(roomId)).members.map((m) => m.id)).toEqual([ana.id, beto.id]);
  });
});

describe('avisos en disco', () => {
  it('guarda las personas de la sala y la bandeja', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'oblicua-avisos-'));
    try {
      const store = new FileAccountStore(dir);
      const user = 'cuenta-de-prueba-1';
      await store.changeRoom('sala-1', { type: 'join', member: { id: user, name: 'Ana' } });
      await store.changeRoom('sala-1', { type: 'thread', threadId: 'h', userId: user });
      await store.changeInbox(user, { type: 'synced' });
      const again = new FileAccountStore(dir);
      expect(await again.room('sala-1')).toEqual({
        members: [{ id: user, name: 'Ana' }],
        threads: { h: [user] },
      });
      expect(await again.inbox(user)).toEqual({ notices: [], synced: true });
      expect(await again.room('otra')).toEqual(EMPTY_ROOM);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
