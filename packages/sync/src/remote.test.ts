import { createServer } from 'node:net';
import { updateNodes } from '@oblik/core';
import { exampleFile } from '@oblik/core/testing';
import { LoroDoc } from 'loro-crdt';
import { SimpleServer } from 'loro-websocket/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { loroFromFile, openLoroSession } from './loro/session';
import { connectRemote, roomUrl } from './remote';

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
  (globalThis as { WebSocket?: unknown }).WebSocket = WebSocket;
  const port = await freePort();
  server = new SimpleServer({
    port,
    authenticate: async (_room, _crdt, auth) =>
      new TextDecoder().decode(auth) === 'solo-lectura' ? 'read' : 'write',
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
    expect(roomUrl('wss://sync.oblik.app/', 'abc')).toBe('wss://sync.oblik.app/?room=abc');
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
    await until(() => beto.opacityOf(session.doc, 'rect00000001') === 0.25);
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
