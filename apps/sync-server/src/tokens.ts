/**
 * Enlaces para compartir como "capability tokens": quien tiene el token tiene el permiso, sin
 * cuentas ni base de datos. El token lleva la sala, el permiso y el vencimiento, y va firmado
 * con HMAC-SHA256 con un secreto que solo conoce el servidor.
 *
 * Formato: `v1.<payload en base64url>.<firma en base64url>`. La firma cubre el texto
 * `v1.<payload en base64url>`. Usa solo Web Crypto, así que corre igual en Node y en Workers.
 */

export type RoomPermission = 'read' | 'write';

export interface TokenPayload {
  roomId: string;
  permission: RoomPermission;
  /** Instante de vencimiento en milisegundos desde la época; sin él, no vence. */
  expiresAt?: number;
}

const VERSION = 'v1';
/** Un token legítimo mide unas pocas decenas de bytes; el tope evita trabajo con basura grande. */
const MAX_TOKEN_LENGTH = 2048;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('base64url inválido');
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Crea el token de un enlace para `payload.roomId` con el permiso indicado. */
export async function createToken(secret: string, payload: TokenPayload): Promise<string> {
  if (secret.length === 0) throw new Error('El secreto de los tokens no puede estar vacío');
  const body = {
    roomId: payload.roomId,
    permission: payload.permission,
    ...(payload.expiresAt === undefined ? {} : { expiresAt: payload.expiresAt }),
  };
  const signed = `${VERSION}.${toBase64Url(encoder.encode(JSON.stringify(body)))}`;
  const signature = await crypto.subtle.sign(
    'HMAC',
    await importKey(secret),
    encoder.encode(signed),
  );
  return `${signed}.${toBase64Url(new Uint8Array(signature))}`;
}

function parsePayload(value: unknown): TokenPayload | null {
  if (typeof value !== 'object' || value === null) return null;
  const { roomId, permission, expiresAt } = value as Record<string, unknown>;
  if (typeof roomId !== 'string' || roomId.length === 0) return null;
  if (permission !== 'read' && permission !== 'write') return null;
  if (expiresAt === undefined) return { roomId, permission };
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null;
  return { roomId, permission, expiresAt };
}

/**
 * Devuelve el contenido del token, o `null` si está mal formado, la firma no corresponde o ya
 * venció. La firma se compara con `crypto.subtle.verify`, que lo hace en tiempo constante.
 */
export async function verifyToken(
  secret: string,
  token: string,
  now: number = Date.now(),
): Promise<TokenPayload | null> {
  if (secret.length === 0 || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const [, encodedPayload, encodedSignature] = parts as [string, string, string];

  try {
    const signature = fromBase64Url(encodedSignature);
    const valid = await crypto.subtle.verify(
      'HMAC',
      await importKey(secret),
      signature,
      encoder.encode(`${VERSION}.${encodedPayload}`),
    );
    if (!valid) return null;
    const payload = parsePayload(JSON.parse(decoder.decode(fromBase64Url(encodedPayload))));
    if (payload === null) return null;
    if (payload.expiresAt !== undefined && payload.expiresAt <= now) return null;
    return payload;
  } catch {
    return null;
  }
}
