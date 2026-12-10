/**
 * Cuentas (H38, ADR 0055): se entra con la cuenta de OBLICUA AI, que es de Supabase. El editor
 * manda el token de la sesión (`Authorization: Bearer <jwt>`) y acá se verifica con las claves
 * públicas del proyecto (JWKS, ES256): no hace falta ningún secreto de OBLICUA.
 */

export interface AccountUser {
  /** Id de la persona en OBLICUA (el `sub` del token). */
  readonly id: string;
  readonly email?: string;
}

/** Devuelve quién es, o `null` si el token no es válido, venció o es de otro proyecto. */
export type VerifyAccount = (token: string) => Promise<AccountUser | null>;

export interface SupabaseAuthOptions {
  /** Proyecto de Supabase, por ejemplo `https://abc.supabase.co`. */
  readonly url: string;
  /** Claves fijas en lugar de bajarlas (pruebas y desarrollo sin conexión). */
  readonly keys?: readonly JsonWebKey[];
  readonly fetch?: typeof fetch;
  /** Hora actual en milisegundos. */
  readonly now?: () => number;
}

interface KeySet {
  keys: Map<string, CryptoKey>;
  fetchedAt: number;
}

/** Cache por proyecto, compartido entre pedidos (en Workers se crea un manejador por pedido). */
const cache = new Map<string, KeySet>();
const KEYS_TTL_MS = 60 * 60 * 1000;
/** Si llega un `kid` desconocido se vuelven a bajar, pero no más de una vez por minuto. */
const REFETCH_MIN_MS = 60 * 1000;

function base64UrlBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function parseJson(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function importKeys(jwks: readonly JsonWebKey[]): Promise<Map<string, CryptoKey>> {
  const keys = new Map<string, CryptoKey>();
  for (const jwk of jwks) {
    const kid = (jwk as { kid?: unknown }).kid;
    if (typeof kid !== 'string' || jwk.kty !== 'EC' || jwk.crv !== 'P-256') continue;
    try {
      const { kty, crv, x, y } = jwk;
      const key = await crypto.subtle.importKey(
        'jwk',
        { kty, crv, x, y, ext: true } as JsonWebKey,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      );
      keys.set(kid, key);
    } catch {
      // Una clave mal formada se ignora.
    }
  }
  return keys;
}

/** Verificador de tokens de Supabase (ES256). */
export function createSupabaseVerifier(options: SupabaseAuthOptions): VerifyAccount {
  const base = options.url.replace(/\/$/, '');
  const issuer = `${base}/auth/v1`;
  const fetchImpl = options.fetch ?? fetch;
  const now = options.now ?? Date.now;

  async function keySet(force: boolean): Promise<KeySet> {
    const cached = cache.get(base);
    if (options.keys) {
      if (cached) return cached;
      const fixed = { keys: await importKeys(options.keys), fetchedAt: now() };
      cache.set(base, fixed);
      return fixed;
    }
    const fresh = cached && now() - cached.fetchedAt < KEYS_TTL_MS;
    const canRefetch = !cached || now() - cached.fetchedAt > REFETCH_MIN_MS;
    if (cached && (fresh || !canRefetch) && !(force && canRefetch)) return cached;
    try {
      const response = await fetchImpl(`${issuer}/.well-known/jwks.json`);
      if (!response.ok) throw new Error(`JWKS ${response.status}`);
      const body = (await response.json()) as { keys?: JsonWebKey[] };
      const next = { keys: await importKeys(body.keys ?? []), fetchedAt: now() };
      cache.set(base, next);
      return next;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  }

  return async (token) => {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [rawHeader, rawPayload, rawSignature] = parts as [string, string, string];
    let header: Record<string, unknown> | null;
    let payload: Record<string, unknown> | null;
    let signature: Uint8Array<ArrayBuffer>;
    try {
      header = parseJson(base64UrlBytes(rawHeader));
      payload = parseJson(base64UrlBytes(rawPayload));
      signature = base64UrlBytes(rawSignature);
    } catch {
      return null;
    }
    if (!header || !payload || header.alg !== 'ES256' || typeof header.kid !== 'string') {
      return null;
    }
    let keys: KeySet;
    try {
      keys = await keySet(false);
      if (!keys.keys.has(header.kid)) keys = await keySet(true);
    } catch {
      return null;
    }
    const key = keys.keys.get(header.kid);
    if (!key) return null;
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signature,
      new TextEncoder().encode(`${rawHeader}.${rawPayload}`),
    );
    if (!valid) return null;

    const seconds = now() / 1000;
    const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (typeof payload.exp !== 'number' || payload.exp <= seconds) return null;
    if (payload.iss !== issuer || !audience.includes('authenticated')) return null;
    if (payload.role !== 'authenticated' || typeof payload.sub !== 'string') return null;
    if (!/^[A-Za-z0-9-]{8,64}$/.test(payload.sub)) return null;
    return {
      id: payload.sub,
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
    };
  };
}

/** Para pruebas: olvida las claves guardadas. */
export function clearKeyCache(): void {
  cache.clear();
}
