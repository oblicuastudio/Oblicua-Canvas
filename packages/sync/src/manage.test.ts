import 'fake-indexeddb/auto';
import { exampleFile } from '@oblicua-canvas/core/testing';
import { LoroDoc } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { documentRoot } from './loro/document';
import { loroFromFile } from './loro/session';
import { duplicateStoredDocument, renameStoredDocument } from './manage';
import { DocumentRepository } from './storage/repository';

let counter = 0;

async function withDocument() {
  const repo = await DocumentRepository.open({
    databaseName: `oblicua-canvas-manage-${++counter}`,
  });
  const doc = loroFromFile(exampleFile());
  await repo.create('doc1', 'Ejemplo', doc.export({ mode: 'snapshot' }));
  return repo;
}

async function rootName(repo: DocumentRepository, id: string): Promise<unknown> {
  const content = await repo.load(id);
  if (!content) return undefined;
  const doc = new LoroDoc();
  doc.importBatch([content.snapshot, ...content.updates]);
  return documentRoot(doc)?.data.get('name');
}

describe('organizar documentos desde el Inicio', () => {
  it('renombra un documento guardado como un cambio más', async () => {
    const repo = await withDocument();
    expect(await renameStoredDocument(repo, 'doc1', 'Landing nueva')).toBe(true);
    expect(await rootName(repo, 'doc1')).toBe('Landing nueva');
    expect((await repo.list())[0]?.name).toBe('Landing nueva');
    expect(await renameStoredDocument(repo, 'no-existe', 'x')).toBe(false);
  });

  it('duplica un documento con otro nombre y sin sala', async () => {
    const repo = await withDocument();
    await repo.setRemote('doc1', { url: 'ws://x', roomId: 'sala', token: 't' });
    const copy = await duplicateStoredDocument(repo, 'doc1', 'Ejemplo (copia)');
    expect(copy).toBeDefined();
    const list = await repo.list();
    expect(list).toHaveLength(2);
    const duplicated = list.find((entry) => entry.id === copy);
    expect(duplicated?.name).toBe('Ejemplo (copia)');
    expect(duplicated?.remote).toBeUndefined();
    expect(await rootName(repo, copy as string)).toBe('Ejemplo (copia)');
    // El original no cambia.
    expect(await rootName(repo, 'doc1')).not.toBe('Ejemplo (copia)');
  });

  it('guarda favorito, papelera y proyecto sin tocar la fecha de edición', async () => {
    const repo = await withDocument();
    const before = (await repo.list())[0]?.updatedAt;
    await repo.setMeta('doc1', { favorite: true, trashedAt: 123, project: 'p1' });
    let entry = (await repo.list())[0];
    expect(entry).toMatchObject({ favorite: true, trashedAt: 123, project: 'p1' });
    expect(entry?.updatedAt).toBe(before);
    await repo.setMeta('doc1', { favorite: false, trashedAt: null });
    entry = (await repo.list())[0];
    expect(entry?.favorite).toBeUndefined();
    expect(entry?.trashedAt).toBeUndefined();
    expect(entry?.project).toBe('p1');
    // Guardar cambios no borra los datos del Inicio.
    await repo.appendUpdate('doc1', new Uint8Array(), 'Ejemplo');
    expect((await repo.list())[0]?.project).toBe('p1');
  });
});
