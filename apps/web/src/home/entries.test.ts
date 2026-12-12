import { describe, expect, it } from 'vitest';
import { buildEntries, entriesFor, expiredTrash, TRASH_DAYS } from './entries';

const URL = 'wss://canvas.test';
const day = 86_400_000;

describe('lista del Inicio', () => {
  const documents = [
    { id: 'a', name: 'Solo acá', updatedAt: 10, favorite: true },
    {
      id: 'b',
      name: 'En los dos',
      updatedAt: 20,
      project: 'viejo',
      remote: { url: URL, roomId: 'sala-b', token: 't' },
    },
    { id: 'c', name: 'Borrado', updatedAt: 30, trashedAt: 5 },
  ];
  const cloud = [
    { roomId: 'sala-b', name: 'En los dos', updatedAt: 40, token: 't', project: 'p1' },
    { roomId: 'sala-d', name: 'Solo en la nube', updatedAt: 5, token: 't', favorite: true },
  ];

  it('une el dispositivo y la cuenta; la cuenta manda en los datos del Inicio', () => {
    const entries = buildEntries(documents, cloud, URL);
    expect(entries.map((entry) => entry.key)).toEqual(['b', 'c', 'a', 'nube:sala-d']);
    expect(entries[0]).toMatchObject({ updatedAt: 40, project: 'p1', favorite: false });
    expect(entries[3]).toMatchObject({ favorite: true, cloud: { roomId: 'sala-d' } });
  });

  it('cada vista muestra lo suyo, y la papelera no aparece en las demás', () => {
    const entries = buildEntries(documents, cloud, URL);
    const keys = (kind: Parameters<typeof entriesFor>[0]) =>
      entriesFor(kind, entries).map((entry) => entry.key);
    expect(keys({ kind: 'recents' })).toEqual(['b', 'a', 'nube:sala-d']);
    expect(keys({ kind: 'favorites' })).toEqual(['a', 'nube:sala-d']);
    expect(keys({ kind: 'trash' })).toEqual(['c']);
    expect(keys({ kind: 'project', id: 'p1' })).toEqual(['b']);
  });

  it(`a los ${TRASH_DAYS} días la papelera se vacía sola`, () => {
    const now = 100 * day;
    const entries = buildEntries(
      [
        { id: 'nuevo', name: '', updatedAt: 1, trashedAt: now - day },
        { id: 'viejo', name: '', updatedAt: 1, trashedAt: now - (TRASH_DAYS + 1) * day },
      ],
      undefined,
      URL,
    );
    expect(expiredTrash(entries, now).map((entry) => entry.key)).toEqual(['viejo']);
  });
});
