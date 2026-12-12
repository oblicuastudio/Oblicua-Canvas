import 'fake-indexeddb/auto';
import { createServer } from 'node:net';
import { updateNodes } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { LoroDoc } from 'loro-crdt';
import { SimpleServer } from 'loro-websocket/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { loroFromFile, openLoroSession } from './loro/session';
import { type OpenDocument, openDocument, RemoteDeniedError, RemoteTimeoutError } from './open';
import {
  apiUrl,
  connectRemote,
  createRoom,
  createShareToken,
  openRemote,
  RemoteApiError,
  type RemoteStatus,
  readToken,
  roomUrl,
} from './remote';
import { DocumentRepository } from './storage/repository';

/** Un token con la forma de los del servidor (`v1.<payload>.<firma>`), sin firma real. */
function fakeToken(roomId: string, permission: 'read' | 'write', expiresAt?: number): string {
  const json = JSON.stringify({ roomId, permission, ...(expiresAt ? { expiresAt } : {}) });
  const payload = Buffer.from(json).toString('base64url');
  return `v1.${payload}.firma`;
}

let server: SimpleServer;

const opacityOf = (doc: { require(id: string): unknown }, id: string) =>
  (doc.require(id) as { opacity?: number }).opacity;
let url: string;

/** Un puerto libre del sistema. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

beforeAll(async () => {
  // En Node, `ws` emite un error sin oyente si se cierra un socket que todavía conecta (al
  // cerrar sin servidor). En el navegador eso no pasa; acá se le pone un oyente vacío.
  class QuietWebSocket extends WebSocket {
    constructor(...args: ConstructorParameters<typeof WebSocket>) {
      super(...args);
      this.on('error', () => undefined);
    }
  }
  (globalThis as { WebSocket?: unknown }).WebSocket = QuietWebSocket;
  const port = await freePort();
  server = new SimpleServer({
    port,
    authenticate: async (_room, _crdt, auth) => {
      const text = new TextDecoder().decode(auth);
      if (text === 'denegado') return null;
      if (text === 'solo-lectura') return 'read';
      return readToken(text)?.permission ?? 'write';
    },
  });
  await server.start();
  url = `ws://localhost:${port}`;
});

afterAll(async () => {
  await server.stop();
});

async function until(check: () => boolean, timeout = 5000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error('No llegó a tiempo');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('conexión con el servidor de sync', () => {
  it('la sala va también en la URL (para el despliegue en Durable Objects)', () => {
    expect(roomUrl('wss://sync.oblicua.app/', 'abc')).toBe('wss://sync.oblicua.app/?room=abc');
  });

  it('dos sesiones del editor en la misma sala convergen, sin tocar el historial ajeno', async () => {
    const snapshot = loroFromFile(exampleFile()).export({ mode: 'snapshot' });
    const open = () => {
      const doc = new LoroDoc();
      doc.import(snapshot);
      return { doc, ...openLoroSession(doc) };
    };
    const ana = open();
    const beto = open();
    const roomId = `sala-${Date.now()}`;
    const anaRemote = await connectRemote(ana.doc, { url, roomId, token: 'edición' });
    const betoRemote = await connectRemote(beto.doc, { url, roomId, token: 'edición' });
    await anaRemote.synced();
    await betoRemote.synced();

    ana.session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.25 } });
    await until(() => opacityOf(beto.session.doc, 'rect00000001') === 0.25);
    expect(beto.session.history.canUndo).toBe(false);

    // La presencia viaja por la sala efímera.
    anaRemote.presence.set('ana', { name: 'Ana', page: 'page00000001' });
    await until(() => betoRemote.presence.get('ana') !== undefined);
    expect(betoRemote.presence.get('ana')).toMatchObject({ name: 'Ana' });

    await anaRemote.close();
    await betoRemote.close();
  });

  it('con un enlace de solo lectura se recibe, pero lo propio no llega a los demás', async () => {
    const snapshot = loroFromFile(exampleFile()).export({ mode: 'snapshot' });
    const editor = new LoroDoc();
    editor.import(snapshot);
    const viewer = new LoroDoc();
    viewer.import(snapshot);
    const editorSession = openLoroSession(editor).session;
    const viewerSession = openLoroSession(viewer).session;
    const roomId = `sala-lectura-${Date.now()}`;
    const a = await connectRemote(editor, { url, roomId, token: 'edición' });
    const b = await connectRemote(viewer, { url, roomId, token: 'solo-lectura' });
    await a.synced();
    await b.synced();
    editorSession.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.6 } });
    await until(() => opacityOf(viewerSession.doc, 'rect00000001') === 0.6);
    viewerSession.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.1 } });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(opacityOf(editorSession.doc, 'rect00000001')).toBe(0.6);
    await a.close();
    await b.close();
  });
});

describe('enlaces y API HTTP', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lee el permiso y el vencimiento de un token sin verificarlo', () => {
    expect(readToken(fakeToken('sala', 'read', 1234))).toEqual({
      roomId: 'sala',
      permission: 'read',
      expiresAt: 1234,
    });
    expect(readToken(fakeToken('sala', 'write'))).toEqual({ roomId: 'sala', permission: 'write' });
    expect(readToken('solo-lectura')).toBeUndefined();
    expect(readToken('v1.@@@.x')).toBeUndefined();
  });

  it('la API HTTP está en la misma dirección que el WebSocket', () => {
    expect(apiUrl('ws://localhost:8787')).toBe('http://localhost:8787');
    expect(apiUrl('wss://sync.oblicua.app/?room=x')).toBe('https://sync.oblicua.app');
  });

  it('crea salas y enlaces con la API del servidor', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const body = url.endsWith('/api/rooms')
        ? { roomId: 'r1', token: 'llave' }
        : { token: 'enlace-lectura' };
      return new Response(JSON.stringify(body), { status: 201 });
    });
    const link = await createRoom('ws://localhost:8787');
    expect(link).toEqual({ url: 'ws://localhost:8787', roomId: 'r1', token: 'llave' });
    expect(await createShareToken(link, { permission: 'read', expiresInSeconds: 60 })).toBe(
      'enlace-lectura',
    );
    expect(calls[1]?.url).toBe('http://localhost:8787/api/rooms/r1/links');
    expect(calls[1]?.init.headers).toMatchObject({ authorization: 'Bearer llave' });
    expect(JSON.parse(calls[1]?.init.body as string)).toEqual({
      permission: 'read',
      expiresInSeconds: 60,
    });
  });

  it('los errores del servidor llegan con su código', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response(JSON.stringify({ error: 'Token de solo lectura' }), { status: 403 }),
    );
    const error = await createShareToken(
      { url: 'ws://localhost:8787', roomId: 'r1', token: 'x' },
      { permission: 'write' },
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RemoteApiError);
    expect(error).toMatchObject({ status: 403, message: 'Token de solo lectura' });

    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await expect(createRoom('ws://localhost:1')).rejects.toMatchObject({ status: 0 });
  });
});

describe('estado de la conexión', () => {
  it('pasa de conectando a conectado, y avisa si el enlace no sirve', async () => {
    const doc = loroFromFile(exampleFile());
    const remote = openRemote(doc, { url, roomId: `sala-estado-${Date.now()}`, token: 'x' });
    const seen: RemoteStatus[] = [remote.status()];
    remote.onStatus((status) => seen.push(status));
    await remote.synced();
    expect(seen).toEqual(['connecting', 'connected']);
    await remote.close();
    expect(remote.status()).toBe('disconnected');

    const denied = openRemote(new LoroDoc(), { url, roomId: 'sala-x', token: 'denegado' });
    await expect(denied.joined()).rejects.toThrow();
    expect(denied.status()).toBe('denied');
    await denied.close();
    await expect(
      connectRemote(new LoroDoc(), { url, roomId: 'x', token: 'denegado' }),
    ).rejects.toThrow();
  });

  it('sin servidor queda sin conexión, sin bloquear', async () => {
    const port = await freePort();
    const remote = openRemote(new LoroDoc(), {
      url: `ws://localhost:${port}`,
      roomId: 'r',
      token: 'x',
    });
    await until(() => remote.status() === 'disconnected');
    await remote.close();
  });
});

describe('documentos compartidos en el dispositivo', () => {
  let counter = 0;
  const names = { document: 'Sin título', page: 'Página 1' };
  const opened: OpenDocument[] = [];
  const repository = () =>
    DocumentRepository.open({ databaseName: `oblicua-canvas-remoto-${++counter}` });
  const open = async (options: Omit<Parameters<typeof openDocument>[0], 'newDocument'>) => {
    const document = await openDocument({
      newDocument: names,
      persistence: { debounceMs: 5 },
      tabs: false,
      ...options,
    });
    opened.push(document);
    return document;
  };

  afterEach(async () => {
    for (const document of opened.splice(0)) await document.close();
  });

  it('compartir, abrir el enlace en otro dispositivo, editar y volver a abrir', async () => {
    const ana = await open({ repository: await repository() });
    const roomId = `sala-doc-${Date.now()}`;
    const link = { url, roomId, token: fakeToken(roomId, 'write') };
    const remote = ana.connect(link);
    await remote.synced();
    expect(ana.remote).toBe(remote);

    // Beto no tiene el documento: lo baja del servidor y lo guarda.
    const betoRepo = await repository();
    const beto = await open({ repository: betoRepo, room: link });
    expect(beto.session.doc.rootId).toBe(ana.session.doc.rootId);
    expect((await betoRepo.list())[0]?.remote).toEqual(link);
    expect(beto.session.readOnly).toBe(false);

    const page = ana.session.doc.pages()[0] as string;
    ana.session.execute(updateNodes, { ids: [page], props: { name: 'De Ana' } });
    await until(() => beto.session.doc.require(page).name === 'De Ana');

    // Al volver a abrir el enlace se usa la copia del dispositivo y se conecta solo.
    await beto.close();
    opened.splice(opened.indexOf(beto), 1);
    const again = await open({ repository: betoRepo, room: link });
    expect(again.id).toBe(beto.id);
    expect(again.session.doc.require(page).name).toBe('De Ana');
    await again.remote?.synced();
    expect(again.remote?.status()).toBe('connected');
  });

  it('un enlace de solo lectura deja la sesión en solo lectura', async () => {
    const ana = await open({ repository: await repository() });
    const roomId = `sala-lectura-doc-${Date.now()}`;
    await ana.connect({ url, roomId, token: fakeToken(roomId, 'write') }).synced();
    const viewer = await open({
      repository: await repository(),
      room: { url, roomId, token: fakeToken(roomId, 'read') },
    });
    expect(viewer.remote?.permission).toBe('read');
    expect(viewer.session.readOnly).toBe(true);
    expect(viewer.comments.readOnly).toBe(true);

    // Los comentarios de quien edita llegan a quien solo ve.
    const page = ana.session.doc.pages()[0] as string;
    ana.comments.create({ page, position: { x: 1, y: 1 }, author: 'Ana', body: 'Mirá esto' });
    await until(() => viewer.comments.threads().length === 1);
  });

  it('la copia del dispositivo se queda con el enlace que da más permiso', async () => {
    const ana = await open({ repository: await repository() });
    const roomId = `sala-permiso-${Date.now()}`;
    await ana.connect({ url, roomId, token: fakeToken(roomId, 'write') }).synced();
    const repo = await repository();
    const read = { url, roomId, token: fakeToken(roomId, 'read') };
    const write = { url, roomId, token: fakeToken(roomId, 'write') };
    const first = await open({ repository: repo, room: read });
    await first.close();
    opened.splice(opened.indexOf(first), 1);
    const second = await open({ repository: repo, room: write });
    expect(second.session.readOnly).toBe(false);
    await second.close();
    opened.splice(opened.indexOf(second), 1);
    const third = await open({ repository: repo, room: read });
    expect(third.remote?.token).toBe(write.token);
  });

  it('una sala que no está en el dispositivo y no llega a tiempo da un error claro', async () => {
    const port = await freePort();
    await expect(
      open({
        repository: await repository(),
        room: { url: `ws://localhost:${port}`, roomId: 'nadie', token: 'x' },
        roomTimeoutMs: 300,
      }),
    ).rejects.toBeInstanceOf(RemoteTimeoutError);
  });

  it('un enlace que el servidor rechaza da un error propio', async () => {
    await expect(
      open({ repository: await repository(), room: { url, roomId: 'nadie', token: 'denegado' } }),
    ).rejects.toBeInstanceOf(RemoteDeniedError);
  });
});

describe('organizar documentos de la nube', () => {
  it('renombra y copia el documento de una sala sin abrirlo', async () => {
    const { copyRoomToDevice, renameRoomDocument } = await import('./manage');
    const { documentRoot } = await import('./loro/document');
    const owner = loroFromFile(exampleFile());
    const roomId = `sala-nube-${Date.now()}`;
    const link = { url, roomId, token: 'edición' };
    const remote = await connectRemote(owner, link);
    await remote.synced();

    expect(await renameRoomDocument(link, 'Nombre nuevo', { settleMs: 200 })).toBe(true);
    await until(() => documentRoot(owner)?.data.get('name') === 'Nombre nuevo');

    const repo = await DocumentRepository.open({
      databaseName: `oblicua-canvas-nube-${Date.now()}`,
    });
    const id = await copyRoomToDevice(repo, link, 'Copia');
    const [copy] = await repo.list();
    expect(copy).toMatchObject({ id, name: 'Copia' });
    expect(copy?.remote).toBeUndefined();
    // La sala sigue con su nombre.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(documentRoot(owner)?.data.get('name')).toBe('Nombre nuevo');
    await remote.close();
  });
});
