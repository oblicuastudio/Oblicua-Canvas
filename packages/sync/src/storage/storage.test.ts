import 'fake-indexeddb/auto';
import { createNode, updateNodes } from '@oblicua-canvas/core';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { jsonEqual } from '@oblicua-canvas/format';
import { LoroDoc } from 'loro-crdt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileFromLoro, loroFromFile } from '../loro/session';
import { type OpenDocument, openDocument } from '../open';
import { LocalPersistence } from './persistence';
import { DocumentRepository } from './repository';

let counter = 0;
const names = { document: 'Sin título', page: 'Página 1' };
const opened: OpenDocument[] = [];

/** Cada test usa su propia base de datos. */
async function repository(): Promise<DocumentRepository> {
  return DocumentRepository.open({ databaseName: `oblicua-canvas-test-${++counter}` });
}

async function open(repo: DocumentRepository, documentId?: string): Promise<OpenDocument> {
  const doc = await openDocument({
    repository: repo,
    newDocument: names,
    persistence: { debounceMs: 5 },
    tabs: false,
    ...(documentId ? { documentId } : {}),
  });
  opened.push(doc);
  return doc;
}

afterEach(async () => {
  for (const doc of opened.splice(0)) await doc.close();
});

describe('DocumentRepository', () => {
  it('guarda, lista, carga y borra documentos', async () => {
    let clock = 1000;
    const repo = await DocumentRepository.open({
      databaseName: `oblicua-canvas-test-${++counter}`,
      now: () => clock,
    });
    const snapshot = loroFromFile(exampleFile()).export({ mode: 'snapshot' });
    await repo.create('a', 'Uno', snapshot);
    clock = 2000;
    await repo.create('b', 'Dos', snapshot);
    expect(await repo.list()).toEqual([
      { id: 'b', name: 'Dos', updatedAt: 2000 },
      { id: 'a', name: 'Uno', updatedAt: 1000 },
    ]);
    expect(await repo.has('a')).toBe(true);
    expect((await repo.load('a'))?.snapshot).toEqual(snapshot);
    await repo.delete('a');
    expect(await repo.has('a')).toBe(false);
    expect(await repo.load('a')).toBeUndefined();
  });

  it('compactar une snapshot y cambios sin perder nada, también de otra pestaña', async () => {
    const repo = await repository();
    const doc = loroFromFile(exampleFile());
    await repo.create('d', 'Doc', doc.export({ mode: 'snapshot' }));

    // Otra pestaña guardó un cambio que esta todavía no recibió.
    const other = new LoroDoc();
    other.import(doc.export({ mode: 'snapshot' }));
    const before = other.oplogVersion();
    other.getTree('nodes').getNodes()[0]?.data.set('name', 'Cambiado por otra pestaña');
    other.commit();
    expect(
      await repo.appendUpdate('d', other.export({ mode: 'update', from: before }), 'Doc'),
    ).toBe(1);

    await repo.compact('d', doc, 'Doc');
    const stored = await repo.load('d');
    expect(stored?.updates).toEqual([]);
    const reloaded = new LoroDoc();
    reloaded.import(stored?.snapshot as Uint8Array);
    expect(fileFromLoro(reloaded).document.name).toBe('Cambiado por otra pestaña');
  });

  it('recuerda la sala de un documento compartido, también al compactar', async () => {
    const repo = await repository();
    const doc = loroFromFile(exampleFile());
    const link = { url: 'ws://localhost:8787', roomId: 'sala-1', token: 'v1.x.y' };
    await repo.create('d', 'Doc', doc.export({ mode: 'snapshot' }));
    await repo.create('e', 'Otro', doc.export({ mode: 'snapshot' }));
    expect(await repo.remoteOf('d')).toBeUndefined();

    await repo.setRemote('d', link);
    expect(await repo.remoteOf('d')).toEqual(link);
    expect((await repo.findByRoom(link.url, 'sala-1'))?.id).toBe('d');
    expect(await repo.findByRoom('wss://otro.servidor', 'sala-1')).toBeUndefined();

    await repo.compact('d', doc, 'Doc');
    expect(await repo.remoteOf('d')).toEqual(link);
    expect((await repo.list()).find((entry) => entry.id === 'd')?.remote).toEqual(link);

    await repo.setRemote('d', undefined);
    expect(await repo.remoteOf('d')).toBeUndefined();
  });
});

describe('LocalPersistence', () => {
  it('guarda los cambios agrupados y compacta cada N guardados', async () => {
    const repo = await repository();
    const doc = loroFromFile(exampleFile());
    await repo.create('d', 'Doc', doc.export({ mode: 'snapshot' }));
    const persistence = new LocalPersistence(repo, 'd', doc, { debounceMs: 5, compactEvery: 2 });
    const statuses: string[] = [];
    persistence.onStatusChange((status) => statuses.push(status));

    const root = doc.getTree('nodes').getNodes()[0];
    root?.data.set('name', 'Uno');
    doc.commit();
    await vi.waitFor(() => expect(persistence.status).toBe('saved'));
    expect((await repo.load('d'))?.updates).toHaveLength(1);

    root?.data.set('name', 'Dos');
    doc.commit();
    await persistence.flush();
    // Al llegar a 2 cambios se compactó.
    expect((await repo.load('d'))?.updates).toHaveLength(0);
    expect(statuses).toContain('saving');
    expect(persistence.status).toBe('saved');
    persistence.dispose();
  });
});

describe('cerrar la pestaña con cambios sin guardar', () => {
  const memory = () => {
    const values = new Map<string, string>();
    return {
      values,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    };
  };

  it('lo último se recupera al volver a abrir, aunque IndexedDB no haya llegado', async () => {
    const repo = await repository();
    const doc = loroFromFile(exampleFile());
    await repo.create('d', 'Doc', doc.export({ mode: 'snapshot' }));
    const rescue = memory();
    const persistence = new LocalPersistence(repo, 'd', doc, { debounceMs: 60_000, rescue });
    // Sin cambios no se anota nada.
    persistence.saveBeforeLeaving();
    expect(rescue.values.size).toBe(0);

    doc.getTree('nodes').getNodes()[0]?.data.set('name', 'Lo último');
    doc.commit();
    // La página se va: el guardado normal se corta.
    vi.spyOn(repo, 'appendUpdate').mockImplementation(() => new Promise(() => undefined));
    persistence.saveBeforeLeaving();
    persistence.dispose();
    await new Promise((resolve) => setTimeout(resolve, 5));
    vi.restoreAllMocks();
    expect(rescue.values.size).toBe(1);

    const stored = await repo.load('d');
    const again = new LoroDoc();
    again.importBatch([stored?.snapshot as Uint8Array, ...(stored?.updates ?? [])]);
    const next = new LocalPersistence(repo, 'd', again, { debounceMs: 5, rescue });
    await next.recover();
    expect(again.getTree('nodes').getNodes()[0]?.data.get('name')).toBe('Lo último');
    expect((await repo.load('d'))?.updates).toHaveLength(1);
    expect(rescue.values.size).toBe(0);
    next.dispose();
  });
});

describe('openDocument', () => {
  it('crea un documento nuevo y lo vuelve a abrir igual, con lo editado', async () => {
    const repo = await repository();
    const first = await open(repo);
    expect(first.session.doc.require(first.session.doc.rootId).name).toBe('Sin título');
    const shape = first.session.execute(createNode, {
      type: 'rectangle',
      props: { name: 'Rectángulo 1', size: { width: 10, height: 10 } },
    });
    first.session.execute(updateNodes, { ids: [shape], props: { opacity: 0.5 } });
    const saved = first.session.toFile();
    await first.close();
    opened.splice(0);

    const second = await open(repo, first.id);
    expect(second.id).toBe(first.id);
    expect(jsonEqual(second.session.toFile(), saved)).toBe(true);
    expect((await repo.list()).map((doc) => doc.id)).toEqual([first.id]);
  });

  it('importar un archivo lo guarda como documento nuevo; dos veces, dos copias', async () => {
    const repo = await repository();
    const file = exampleFile();
    const importOnce = async () => {
      const doc = await openDocument({
        repository: repo,
        newDocument: names,
        file,
        persistence: { debounceMs: 5 },
        tabs: false,
      });
      opened.push(doc);
      return doc;
    };
    const first = await importOnce();
    expect(first.id).toBe(file.document.id);
    expect(jsonEqual(first.session.toFile(), file)).toBe(true);
    const second = await importOnce();
    expect(second.id).not.toBe(first.id);
    expect((await repo.list()).map((doc) => doc.id).sort()).toEqual([first.id, second.id].sort());
    // Lo importado se vuelve a abrir desde el dispositivo igual.
    await first.close();
    opened.splice(opened.indexOf(first), 1);
    const again = await open(repo, first.id);
    expect(jsonEqual(again.session.toFile(), file)).toBe(true);
  });

  it('los comentarios quedan en el dispositivo', async () => {
    const repo = await repository();
    const first = await open(repo);
    const page = first.session.doc.pages()[0] as string;
    first.comments.create({ page, position: { x: 1, y: 2 }, author: 'Ana', body: 'Hola' });
    await first.close();
    opened.splice(opened.indexOf(first), 1);
    const again = await open(repo, first.id);
    expect(again.comments.threads().map((thread) => thread.messages[0]?.body)).toEqual(['Hola']);
  });

  it('si el id guardado no existe, crea uno nuevo', async () => {
    const repo = await repository();
    const doc = await open(repo, 'inexistente');
    expect(doc.id).not.toBe('inexistente');
    expect(await repo.has(doc.id)).toBe(true);
  });
});

describe('TabSync', () => {
  it('dos pestañas del mismo documento convergen, en los dos sentidos', async () => {
    const repo = await repository();
    const created = await open(repo);
    await created.persistence.flush();
    const tabA = await openDocument({
      repository: repo,
      documentId: created.id,
      newDocument: names,
      tabs: true,
    });
    const tabB = await openDocument({
      repository: repo,
      documentId: created.id,
      newDocument: names,
      tabs: true,
    });
    opened.push(tabA, tabB);

    const fromA = tabA.session.execute(createNode, {
      type: 'ellipse',
      props: { name: 'De A', size: { width: 4, height: 4 } },
    });
    await vi.waitFor(() => expect(tabB.session.doc.has(fromA)).toBe(true));

    const fromB = tabB.session.execute(createNode, {
      type: 'rectangle',
      props: { name: 'De B', size: { width: 4, height: 4 } },
    });
    await vi.waitFor(() => expect(tabA.session.doc.has(fromB)).toBe(true));
    expect(jsonEqual(tabA.session.toFile(), tabB.session.toFile())).toBe(true);
    expect(tabB.session.history.canUndo).toBe(true);
    expect(tabB.session.history.undoCount).toBe(1);
  });

  it('una pestaña que se abre tarde recibe lo que las otras no guardaron todavía', async () => {
    const repo = await repository();
    const tabA = await openDocument({
      repository: repo,
      newDocument: names,
      tabs: true,
      persistence: { debounceMs: 60_000 },
    });
    opened.push(tabA);
    const shape = tabA.session.execute(createNode, {
      type: 'rectangle',
      props: { size: { width: 1, height: 1 } },
    });
    // Todavía no se guardó: la pestaña nueva solo puede enterarse por el saludo.
    const tabB = await openDocument({
      repository: repo,
      documentId: tabA.id,
      newDocument: names,
      tabs: true,
    });
    opened.push(tabB);
    await vi.waitFor(() => expect(tabB.session.doc.has(shape)).toBe(true));
  });
});
