/**
 * Enlaces para compartir (H19, ADR 0036): `https://editor/#sala=<id>&token=<token>`.
 *
 * Sala y token van en el fragmento (`#`), no en la consulta (`?`): el navegador no manda el
 * fragmento al servidor que sirve el editor, así el token no queda en sus registros. Igual se
 * aceptan en la consulta, por si alguien arma el enlace a mano.
 */
export interface RoomLinkParams {
  roomId: string;
  token: string;
}

const ROOM = 'sala';
const TOKEN = 'token';

/** Sala y token del enlace con el que se abrió el editor, si hay. */
export function readRoomLink(
  location: Pick<Location, 'hash' | 'search'>,
): RoomLinkParams | undefined {
  for (const source of [location.hash.replace(/^#/, ''), location.search.replace(/^\?/, '')]) {
    const params = new URLSearchParams(source);
    const roomId = params.get(ROOM);
    const token = params.get(TOKEN);
    if (roomId && token) return { roomId, token };
  }
  return undefined;
}

/** Enlace para compartir una sala desde el editor que está en `base`. */
export function roomLinkUrl(
  link: RoomLinkParams,
  base: Pick<Location, 'origin' | 'pathname'>,
): string {
  const params = new URLSearchParams({ [ROOM]: link.roomId, [TOKEN]: link.token });
  return `${base.origin}${base.pathname}#${params.toString()}`;
}

/**
 * Saca la sala y el token de la barra de direcciones (después de abrir el enlace), sin recargar:
 * el documento ya quedó en el dispositivo y al recargar se abre solo.
 */
export function clearRoomLink(): void {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  for (const params of [hash, url.searchParams]) {
    params.delete(ROOM);
    params.delete(TOKEN);
  }
  const rest = hash.toString();
  url.hash = rest ? `#${rest}` : '';
  window.history.replaceState(window.history.state, '', url.toString());
}
