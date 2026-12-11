import { create } from 'zustand';
import { SYNC_URL } from '../collab/collab';

/**
 * Cuenta de Oblicua Canvas (ADR 0057): mail y contraseña, guardadas en el servidor de Oblicua
 * Canvas (el mismo de la colaboración). Al entrar, el servidor devuelve un token de sesión que
 * dura 30 días y queda en este navegador.
 */

export interface AccountProfile {
  id: string;
  email: string;
  name: string | undefined;
}

interface AccountState {
  status: 'loading' | 'signed-out' | 'signed-in';
  profile: AccountProfile | undefined;
  dialogOpen: boolean;
  /** El diálogo abre en "entrar" o en "crear cuenta". */
  dialogMode: 'sign-in' | 'sign-up';
  setDialogOpen: (open: boolean, mode?: 'sign-in' | 'sign-up') => void;
}

export const useAccount = create<AccountState>((set) => ({
  status: 'loading',
  profile: undefined,
  dialogOpen: false,
  dialogMode: 'sign-in',
  setDialogOpen: (open, mode) =>
    set(mode ? { dialogOpen: open, dialogMode: mode } : { dialogOpen: open }),
}));

const STORAGE_KEY = 'oblicua-canvas.cuenta';

interface StoredSession {
  token: string;
  expiresAt: number;
  profile: AccountProfile;
}

function readSession(): StoredSession | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    const session = JSON.parse(raw) as StoredSession;
    if (typeof session.token !== 'string' || session.expiresAt <= Date.now()) return undefined;
    return session;
  } catch {
    return undefined;
  }
}

function writeSession(session: StoredSession | undefined): void {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento: la sesión dura lo que dura la pestaña.
  }
}

const listeners = new Set<(profile: AccountProfile | undefined) => void>();

/** Avisa cuando se entra o se sale (para subir los documentos de este navegador, por ejemplo). */
export function onAccountChange(listener: (profile: AccountProfile | undefined) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let current: StoredSession | undefined;

function apply(session: StoredSession | undefined): void {
  const previous = current?.profile.id;
  current = session;
  writeSession(session);
  useAccount.setState({
    status: session ? 'signed-in' : 'signed-out',
    profile: session?.profile,
  });
  if (previous !== session?.profile.id)
    for (const listener of listeners) listener(session?.profile);
}

/** Lee la sesión guardada. Otra pestaña que entra o sale también se refleja acá. */
export async function startAccount(): Promise<void> {
  apply(readSession());
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) apply(readSession());
  });
}

export class AccountError extends Error {
  override readonly name = 'AccountError';
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function post(path: 'registro' | 'entrar', body: unknown): Promise<void> {
  const { apiUrl } = await import('@oblicua-canvas/sync');
  let response: Response;
  try {
    response = await fetch(`${apiUrl(SYNC_URL)}/api/cuenta/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AccountError(0, 'Sin conexión');
  }
  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    expiresAt?: number;
    cuenta?: { id: string; email: string; name: string | null };
  };
  if (!response.ok || !data.token || !data.cuenta || !data.expiresAt) {
    throw new AccountError(response.status, data.error ?? `Error ${response.status}`);
  }
  apply({
    token: data.token,
    expiresAt: data.expiresAt,
    profile: {
      id: data.cuenta.id,
      email: data.cuenta.email,
      name: data.cuenta.name ?? undefined,
    },
  });
}

export function signUp(email: string, password: string, name: string): Promise<void> {
  return post('registro', { email: email.trim(), password, name: name.trim() || undefined });
}

export function signIn(email: string, password: string): Promise<void> {
  return post('entrar', { email: email.trim(), password });
}

export async function signOut(): Promise<void> {
  apply(undefined);
}

/** Token de la sesión para el servidor, o `undefined` sin sesión (o si venció). */
export async function accessToken(): Promise<string | undefined> {
  if (current && current.expiresAt <= Date.now()) apply(undefined);
  return current?.token;
}
