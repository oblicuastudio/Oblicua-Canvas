import { describe, expect, it } from 'vitest';
import { clearRoomLink, readRoomLink, roomLinkUrl } from './link';

describe('enlaces para compartir', () => {
  it('van en el fragmento, así el token no llega al servidor del editor', () => {
    const url = roomLinkUrl(
      { roomId: 'a1', token: 'v1.abc-_.firma' },
      { origin: 'https://oblicua.app', pathname: '/editor/' },
    );
    expect(url).toBe('https://oblicua.app/editor/#sala=a1&token=v1.abc-_.firma');
    expect(readRoomLink(new URL(url))).toEqual({ roomId: 'a1', token: 'v1.abc-_.firma' });
  });

  it('también se leen de la consulta, y sin sala o sin token no hay enlace', () => {
    expect(readRoomLink(new URL('https://oblicua.app/?sala=b&token=t'))).toEqual({
      roomId: 'b',
      token: 't',
    });
    expect(readRoomLink(new URL('https://oblicua.app/#sala=b'))).toBeUndefined();
    expect(readRoomLink(new URL('https://oblicua.app/?escena=sintetica'))).toBeUndefined();
  });

  it('al abrirlo, sala y token salen de la barra de direcciones y queda lo demás', () => {
    window.history.replaceState(null, '', '/?escena=x#sala=c&token=t&otro=1');
    clearRoomLink();
    expect(window.location.search).toBe('?escena=x');
    expect(window.location.hash).toBe('#otro=1');
    expect(readRoomLink(window.location)).toBeUndefined();
  });
});
