import { exampleFile } from '@oblicua-canvas/core/testing';
import { jsonEqual } from '@oblicua-canvas/format';
import { LoroDoc } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { aliveChildren, documentRoot, nodesTree, repairDocument } from './document';
import { fileFromLoro, loroFromFile, openLoroSession } from './session';

describe('archivo ↔ Loro', () => {
  it('ida y vuelta: escribir el archivo en Loro y leerlo devuelve lo mismo', () => {
    const file = exampleFile();
    expect(jsonEqual(fileFromLoro(loroFromFile(file)), file)).toBe(true);
  });

  it('el estado sobrevive a exportar e importar un snapshot', () => {
    const file = exampleFile();
    const copy = new LoroDoc();
    copy.import(loroFromFile(file).export({ mode: 'snapshot' }));
    expect(jsonEqual(fileFromLoro(copy), file)).toBe(true);
  });

  it('conserva los campos que el formato no conoce', () => {
    const file = exampleFile();
    Object.assign(file.document.children[0] ?? {}, { guias: [{ eje: 'x', valor: 10 }] });
    const back = fileFromLoro(loroFromFile(file));
    expect((back.document.children[0] as unknown as Record<string, unknown>).guias).toEqual([
      { eje: 'x', valor: 10 },
    ]);
  });

  it('abre una sesión con el mismo contenido', () => {
    const { session } = openLoroSession(loroFromFile(exampleFile()));
    expect(jsonEqual(session.toFile(), exampleFile())).toBe(true);
  });
});

describe('reparación', () => {
  it('elimina grupos vacíos que dejó la concurrencia', () => {
    const doc = loroFromFile(exampleFile());
    const tree = nodesTree(doc);
    const group = tree.getNodes().find((node) => node.data.get('id') === 'group0000001');
    for (const child of group ? aliveChildren(group) : []) tree.delete(child.id);
    doc.commit();
    expect(repairDocument(doc)).toBe(true);
    const ids = tree.getNodes().map((node) => node.data.get('id'));
    expect(ids).not.toContain('group0000001');
    expect(fileFromLoro(doc).document.children).toHaveLength(2);
  });

  it('crea una página si no queda ninguna', () => {
    const doc = loroFromFile(exampleFile());
    const root = documentRoot(doc);
    for (const page of root ? aliveChildren(root) : []) nodesTree(doc).delete(page.id);
    doc.commit();
    expect(repairDocument(doc)).toBe(true);
    expect(fileFromLoro(doc).document.children).toHaveLength(1);
    expect(repairDocument(doc)).toBe(false);
  });
});
