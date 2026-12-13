import { EphemeralStore } from 'loro-crdt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESENCE_COLORS, Presence, presenceColor, presenceTextColor, readPeer } from './presence';

/** Dos pestañas cuyas presencias se pasan las actualizaciones directo (sin servidor). */
function pair() {
  const a = new EphemeralStore(15_000);
  const b = new EphemeralStore(15_000);
  a.subscribeLocalUpdates((bytes) => b.apply(bytes));
  b.subscribeLocalUpdates((bytes) => a.apply(bytes));
  return { a, b };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('presencia', () => {
  it('cada pestaña ve a las demás, sin verse a sí misma', () => {
    const { a, b } = pair();
    const ana = new Presence(a, { name: 'Ana', page: 'p1' }, { key: 'ana' });
    const beto = new Presence(b, { name: 'Beto' }, { key: 'beto' });
    expect(ana.peers.map((peer) => peer.name)).toEqual(['Beto']);
    expect(beto.peers.map((peer) => peer.name)).toEqual(['Ana']);
    expect(beto.peers[0]).toMatchObject({
      id: 'oblicua-canvas:ana',
      page: 'p1',
      cursor: null,
      selection: [],
      color: presenceColor('oblicua-canvas:ana'),
    });
  });

  it('manda el puntero, la selección y la vista, y avisa a quien escucha', async () => {
    const { a, b } = pair();
    const ana = new Presence(a, { name: 'Ana' }, { key: 'ana' });
    const beto = new Presence(b, { name: 'Beto' }, { key: 'beto' });
    const seen: string[][] = [];
    beto.subscribe((peers) => seen.push(peers.flatMap((peer) => peer.selection)));
    ana.update({
      cursor: { x: 10, y: 20 },
      selection: ['r1'],
      view: { x: 0, y: 0, width: 800, height: 600 },
    });
    ana.update({ cursor: { x: 11, y: 20 } });
    // Los cambios seguidos se juntan: sale uno solo, con lo último.
    await vi.waitFor(() => expect(beto.peers[0]?.cursor).toEqual({ x: 11, y: 20 }));
    expect(beto.peers[0]).toMatchObject({
      selection: ['r1'],
      view: { x: 0, y: 0, width: 800, height: 600 },
    });
    expect(seen.at(-1)).toEqual(['r1']);
  });

  it('al irse, los demás dejan de verla', () => {
    const { a, b } = pair();
    const ana = new Presence(a, { name: 'Ana' }, { key: 'ana' });
    const beto = new Presence(b, { name: 'Beto' }, { key: 'beto' });
    expect(beto.peers).toHaveLength(1);
    ana.dispose();
    expect(beto.peers).toHaveLength(0);
  });

  it('renueva su estado para que no venza', () => {
    vi.useFakeTimers();
    const store = new EphemeralStore(15_000);
    const set = vi.spyOn(store, 'set');
    const presence = new Presence(store, { name: 'Ana' }, { heartbeatMs: 1000 });
    expect(set).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    expect(set).toHaveBeenCalledTimes(4);
    presence.dispose();
    vi.advanceTimersByTime(3000);
    expect(set).toHaveBeenCalledTimes(4);
  });

  it('descarta lo que no tiene forma de presencia', () => {
    expect(readPeer('x', null)).toBeUndefined();
    expect(readPeer('x', { name: 3 })).toBeUndefined();
    const peer = readPeer('x', {
      name: 'n'.repeat(100),
      color: 'rojo',
      cursor: { x: 'a', y: 1 },
      selection: ['a', 2, 'b'],
      view: { x: 0, y: 0, width: 0, height: 10 },
    });
    expect(peer).toMatchObject({ cursor: null, selection: ['a', 'b'], view: null });
    expect(peer?.name).toHaveLength(64);
    expect(peer?.color).toBe(presenceColor('x'));
  });

  it('las reacciones solo traen emojis de la Pizarra (ADR 0066)', () => {
    const good = readPeer('x', { name: 'a', reaction: { id: 'r1', emoji: 'party', x: 4, y: 5 } });
    expect(good?.reaction).toEqual({ id: 'r1', emoji: 'party', x: 4, y: 5 });
    const bad = readPeer('x', { name: 'a', reaction: { id: 'r2', emoji: '<b>', x: 4, y: 5 } });
    expect(bad?.reaction).toBeNull();
    expect(readPeer('x', { name: 'a' })?.reaction).toBeNull();
  });

  it('temporizador, votación, votos y spotlight se validan (ADR 0068)', () => {
    const peer = readPeer('x', {
      name: 'a',
      timer: { id: 't', startedAt: 1, endsAt: null, duration: 60000 },
      voting: { id: 'v', startedAt: 2, votes: 3, ended: false },
      votes: { voting: 'v', targets: ['n1', 'n1', 7, 'n2'] },
      spotlight: true,
    });
    expect(peer).toMatchObject({
      timer: { id: 't', endsAt: null, duration: 60000 },
      voting: { id: 'v', votes: 3, ended: false },
      votes: { voting: 'v', targets: ['n1', 'n1', 'n2'] },
      spotlight: true,
    });
    const bad = readPeer('x', {
      name: 'a',
      timer: { id: 't', startedAt: 1, endsAt: 'pronto', duration: 60000 },
      voting: { id: 'v', startedAt: 2, votes: 500 },
      spotlight: 'sí',
    });
    expect(bad).toMatchObject({ timer: null, voting: null, votes: null, spotlight: false });
  });

  it('ignora las claves que no son de Oblicua Canvas', () => {
    const { a, b } = pair();
    b.set('otra-cosa', { name: 'Intrusa' });
    const ana = new Presence(a, { name: 'Ana' }, { key: 'ana' });
    expect(ana.peers).toEqual([]);
  });

  it('el texto sobre cada color de la paleta se lee (contraste de 4,5 o más)', () => {
    const luminance = (hex: string) => {
      const channel = (offset: number) => {
        const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    };
    for (const color of PRESENCE_COLORS) {
      const [a, b] = [luminance(color), luminance(presenceTextColor(color))].sort((x, y) => y - x);
      expect(((a as number) + 0.05) / ((b as number) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
    expect(presenceTextColor('#3d8bfd')).toBe('#14121a');
    expect(presenceTextColor('#14121a')).toBe('#ffffff');
  });
});
