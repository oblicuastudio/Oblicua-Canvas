import 'fake-indexeddb/auto';
import { updateNodes } from '@oblicua-canvas/core';
import { afterEach, describe, expect, it } from 'vitest';
import { type OpenDocument, openDocument } from '../open';
import { DocumentRepository } from '../storage/repository';
import { readComments } from './comments';
import { VersionsReadOnlyError } from './versions';

let counter = 0;
const opened: OpenDocument[] = [];

async function open(): Promise<OpenDocument> {
  const repository = await DocumentRepository.open({
    databaseName: `oblicua-canvas-versiones-${++counter}`,
  });
  const document = await openDocument({
    repository,
    newDocument: { document: 'Sin título', page: 'Página 1' },
    persistence: { debounceMs: 5 },
    tabs: false,
  });
  opened.push(document);
  return document;
}

afterEach(async () => {
  for (const document of opened.splice(0)) await document.close();
});

const pageName = (document: OpenDocument) =>
  document.session.doc.require(document.session.currentPage).name;

describe('historial de versiones', () => {
  it('guarda puntos con nombre y muestra el documento como estaba', async () => {
    const document = await open();
    const { session, versions } = document;
    const page = session.currentPage;
    const first = versions.save({
      name: 'Primera',
      description: 'Antes del cambio',
      author: 'Ana',
    });
    session.execute(updateNodes, { ids: [page], props: { name: 'Portada' } });
    const second = versions.save({ name: 'Segunda' });

    expect(versions.list().map((point) => point.name)).toEqual(['Segunda', 'Primera']);
    expect(versions.list()[1]).toMatchObject({ description: 'Antes del cambio', author: 'Ana' });
    expect(versions.fileAt(first.id)?.document.children[0]?.name).toBe('Página 1');
    expect(versions.fileAt(second.id)?.document.children[0]?.name).toBe('Portada');
  });

  it('restaurar vuelve el diseño, sin perder comentarios ni versiones, y llega al editor', async () => {
    const document = await open();
    const { session, versions, comments } = document;
    const page = session.currentPage;
    const first = versions.save({ name: 'Original' });
    session.execute(updateNodes, { ids: [page], props: { name: 'Cambiada' } });
    const thread = comments.create({
      page,
      position: { x: 1, y: 2 },
      author: 'Ana',
      body: 'Me gusta',
    });
    const later = versions.save({ name: 'Después' });
    const undoBefore = session.history.canUndo;

    const backup = versions.restore(first.id, { name: '' });
    expect(pageName(document)).toBe('Página 1');
    // El punto de antes de restaurar queda en la lista, con lo que había.
    expect(backup).toBeDefined();
    expect(versions.fileAt(backup?.id as string)?.document.children[0]?.name).toBe('Cambiada');
    expect(versions.list().map((point) => point.id)).toEqual(
      expect.arrayContaining([first.id, later.id, backup?.id]),
    );
    expect(readComments(document.backend.doc).map((entry) => entry.id)).toEqual([thread]);
    // Restaurar no es un paso de deshacer.
    expect(session.history.canUndo).toBe(undoBefore);
  });

  it('cambia el nombre de un guardado automático y borra puntos', async () => {
    const document = await open();
    const { versions } = document;
    const auto = versions.save({ auto: true });
    expect(versions.list()[0]?.auto).toBe(true);

    versions.rename(auto.id, 'Con nombre', 'Ahora sí');
    expect(versions.list()[0]).toMatchObject({ name: 'Con nombre', description: 'Ahora sí' });
    expect(versions.list()[0]?.auto).toBeUndefined();
    versions.remove(auto.id);
    expect(versions.list()).toEqual([]);
  });

  it('en solo lectura no se guarda ni se restaura', async () => {
    const document = await open();
    const point = document.versions.save({ name: 'Uno' });
    document.versions.setReadOnly(true);
    expect(() => document.versions.save({ name: 'Dos' })).toThrow(VersionsReadOnlyError);
    expect(() => document.versions.restore(point.id)).toThrow(VersionsReadOnlyError);
    expect(document.versions.fileAt(point.id)).toBeDefined();
  });
});
