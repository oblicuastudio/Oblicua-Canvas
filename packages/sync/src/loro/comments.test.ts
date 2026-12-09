import { exampleFile } from '@oblicua-canvas/core/testing';
import { LoroDoc } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { CommentStore, CommentsReadOnlyError, readComments } from './comments';
import { fileFromLoro, loroFromFile } from './session';

const PAGE = 'page00000001';

function store(doc = loroFromFile(exampleFile()), start = Date.UTC(2026, 11, 8, 12)) {
  let clock = start;
  let id = 0;
  const comments = new CommentStore(doc, {
    now: () => {
      clock += 1000;
      return new Date(clock);
    },
    idGenerator: () => `c${String(++id).padStart(3, '0')}${Math.random().toString(36).slice(2, 6)}`,
  });
  return { doc, comments };
}

/** Dos copias del mismo documento que se pasan los cambios directo. */
function pair() {
  const a = store();
  const b = store(new LoroDoc(), Date.UTC(2026, 11, 8, 12, 0, 0, 500));
  b.doc.import(a.doc.export({ mode: 'snapshot' }));
  a.doc.subscribeLocalUpdates((bytes) => b.doc.import(bytes));
  b.doc.subscribeLocalUpdates((bytes) => a.doc.import(bytes));
  return { a, b };
}

describe('comentarios en Loro', () => {
  it('abre hilos, responde, edita, resuelve y borra', () => {
    const { comments } = store();
    const loose = comments.create({
      page: PAGE,
      position: { x: 10, y: 20 },
      author: 'Ana',
      body: ' Hola ',
    });
    const anchored = comments.create({
      page: PAGE,
      position: { x: 110, y: 90 },
      anchor: { node: 'rect00000001', offset: { x: 10, y: 10 } },
      author: 'Ana',
      body: '¿Más grande?',
    });
    const reply = comments.reply(anchored, 'Beto', 'Dale');
    expect(comments.threads().map((thread) => thread.id)).toEqual([loose, anchored]);
    expect(comments.thread(loose)?.messages[0]).toMatchObject({ author: 'Ana', body: 'Hola' });
    expect(comments.thread(anchored)).toMatchObject({
      node: 'rect00000001',
      offset: { x: 10, y: 10 },
    });
    expect(comments.thread(anchored)?.messages.map((m) => m.body)).toEqual([
      '¿Más grande?',
      'Dale',
    ]);

    comments.edit(anchored, reply, 'Dale, ya está');
    expect(comments.thread(anchored)?.messages[1]).toMatchObject({ body: 'Dale, ya está' });
    expect(comments.thread(anchored)?.messages[1]?.editedAt).toBeDefined();

    comments.setResolved(anchored, true);
    expect(comments.thread(anchored)?.resolved).toBe(true);
    comments.setResolved(anchored, false);
    expect(comments.thread(anchored)?.resolved).toBeUndefined();

    comments.deleteMessage(anchored, reply);
    expect(comments.thread(anchored)?.messages).toHaveLength(1);
    // Borrar el primer mensaje borra el hilo.
    const first = comments.thread(loose)?.messages[0]?.id as string;
    comments.deleteMessage(loose, first);
    expect(comments.thread(loose)).toBeUndefined();
    expect(() =>
      comments.create({ page: PAGE, position: { x: 0, y: 0 }, author: 'A', body: '  ' }),
    ).toThrow();
  });

  it('mueve un hilo: suelto o pegado a una capa, y se sincroniza', () => {
    const { a, b } = pair();
    const id = a.comments.create({
      page: PAGE,
      position: { x: 10, y: 20 },
      anchor: { node: 'rect00000001', offset: { x: 1, y: 2 } },
      author: 'Ana',
      body: 'Acá',
    });
    a.comments.move(id, { x: 300, y: 40 });
    expect(b.comments.thread(id)).toMatchObject({ position: { x: 300, y: 40 } });
    expect(b.comments.thread(id)?.node).toBeUndefined();
    a.comments.move(id, { x: 5, y: 6 }, { node: 'rect00000001', offset: { x: 3, y: 4 } });
    expect(b.comments.thread(id)).toMatchObject({
      position: { x: 5, y: 6 },
      node: 'rect00000001',
      offset: { x: 3, y: 4 },
    });
    b.comments.setReadOnly(true);
    expect(() => b.comments.move(id, { x: 0, y: 0 })).toThrow(CommentsReadOnlyError);
  });

  it('avisa con cada cambio, propio o ajeno', () => {
    const { a, b } = pair();
    let seen = 0;
    b.comments.subscribe(() => seen++);
    a.comments.create({ page: PAGE, position: { x: 0, y: 0 }, author: 'Ana', body: 'Uno' });
    expect(seen).toBeGreaterThan(0);
    expect(b.comments.threads()).toHaveLength(1);
  });

  it('dos personas responden a la vez y quedan las dos respuestas, en orden', () => {
    const { a, b } = pair();
    const thread = a.comments.create({
      page: PAGE,
      position: { x: 0, y: 0 },
      author: 'Ana',
      body: 'Hilo',
    });
    // Sin conexión entre las dos: cada una responde en su copia.
    const docA = new LoroDoc();
    docA.import(a.doc.export({ mode: 'snapshot' }));
    const docB = new LoroDoc();
    docB.import(b.doc.export({ mode: 'snapshot' }));
    new CommentStore(docA, { now: () => new Date(Date.UTC(2026, 11, 8, 13)) }).reply(
      thread,
      'Ana',
      'Primera',
    );
    new CommentStore(docB, { now: () => new Date(Date.UTC(2026, 11, 8, 14)) }).reply(
      thread,
      'Beto',
      'Segunda',
    );
    docA.import(docB.export({ mode: 'update' }));
    docB.import(docA.export({ mode: 'update' }));
    for (const doc of [docA, docB]) {
      expect(readComments(doc)[0]?.messages.map((m) => m.body)).toEqual([
        'Hilo',
        'Primera',
        'Segunda',
      ]);
    }
  });

  it('van y vuelven en el archivo, y no tocan el árbol de nodos', () => {
    const { doc, comments } = store();
    comments.create({ page: PAGE, position: { x: 5, y: 5 }, author: 'Ana', body: 'Ojo acá' });
    const file = fileFromLoro(doc);
    expect(file.comments).toHaveLength(1);
    const copy = loroFromFile(file);
    expect(readComments(copy)).toEqual(file.comments);
    expect(fileFromLoro(copy).document).toEqual(file.document);
    // Sin comentarios, el archivo no tiene el campo.
    expect(fileFromLoro(loroFromFile(exampleFile())).comments).toBeUndefined();
  });

  it('descarta los hilos mal formados que lleguen de otra copia', () => {
    const { doc, comments } = store();
    doc.getMap('comments').set('roto', { page: 3 } as never);
    doc.commit();
    expect(comments.threads()).toEqual([]);
  });

  it('con un enlace de solo lectura no se comenta', () => {
    const { comments } = store();
    comments.setReadOnly(true);
    expect(() =>
      comments.create({ page: PAGE, position: { x: 0, y: 0 }, author: 'A', body: 'x' }),
    ).toThrow(CommentsReadOnlyError);
  });
});
