/**
 * Sesiones de las cuentas de Oblicua Canvas (ADR 0057). Al entrar, el servidor firma un token
 * con el mismo secreto que los enlaces (HMAC-SHA256); el editor lo manda en cada pedido
 * (`Authorization: Bearer s1.…`). Dura 30 días.
 *
 * Formato: `s1.<payload en base64url>.<firma en base64url>`, con `{ sub, email, name, exp }`.
 */

export interface AccountUser {
  /** Id de la cuenta. */
  readonly id: string;
  readonly email: string;
  readonly name?: string;
}

/** Devuelve quién es, o `null` si el token no es válido o venció. */
export type VerifyAccount = (token: string) => Promise<AccountUser | null>;

const VERSION = 's1';
export const SESSION_DAYS = 30;
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('base64url inválido');
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(`sesion:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function createSession(
  secret: string,
  user: AccountUser,
  now = Date.now(),
): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = toBase64Url(
    encoder.encode(
      JSON.stringify({
        sub: user.id,
        email: user.email,
        ...(user.name ? { name: user.name } : {}),
        exp: expiresAt,
      }),
    ),
  );
  const signed = `${VERSION}.${payload}`;
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(signed));
  return { token: `${signed}.${toBase64Url(new Uint8Array(signature))}`, expiresAt };
}

export function createSessionVerifier(secret: string, now: () => number = Date.now): VerifyAccount {
  return async (token) => {
    if (token.length > 4096) return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== VERSION) return null;
    try {
      const valid = await crypto.subtle.verify(
        'HMAC',
        await key(secret),
        fromBase64Url(parts[2] as string),
        encoder.encode(`${parts[0]}.${parts[1]}`),
      );
      if (!valid) return null;
      const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1] as string))) as {
        sub?: unknown;
        email?: unknown;
        name?: unknown;
        exp?: unknown;
      };
      if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') return null;
      if (typeof claims.exp !== 'number' || claims.exp <= now()) return null;
      return {
        id: claims.sub,
        email: claims.email,
        ...(typeof claims.name === 'string' ? { name: claims.name } : {}),
      };
    } catch {
      return null;
    }
  };
}
