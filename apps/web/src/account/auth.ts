import type { SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';

/**
 * Cuenta (H38, ADR 0055): se entra con la cuenta de OBLICUA AI, que vive en Supabase. El cliente
 * de Supabase se carga recién cuando hace falta, así no pesa en la carga inicial.
 *
 * La dirección del proyecto y su clave publicable son públicas (las usa la web de OBLICUA AI):
 * no dan acceso a nada sin una sesión.
 */
export const AUTH_URL: string =
  import.meta.env.VITE_OBLICUA_AUTH_URL || 'https://dkbsdimpubrqucacdlla.supabase.co';
export const AUTH_KEY: string =
  import.meta.env.VITE_OBLICUA_AUTH_KEY || 'sb_publishable_T20YgM-4TaEIksfArYXH9w_nB_RAJmM';

/** Dónde se crea la cuenta y se recupera la contraseña: en OBLICUA AI. */
export const SIGN_UP_URL = 'https://oblicua-ai.vercel.app/registro';
export const RECOVER_URL = 'https://oblicua-ai.vercel.app/recuperar';

export interface AccountProfile {
  id: string;
  email: string;
  name: string | undefined;
  avatar: string | undefined;
}

interface AccountState {
  status: 'loading' | 'signed-out' | 'signed-in';
  profile: AccountProfile | undefined;
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
}

export const useAccount = create<AccountState>((set) => ({
  status: 'loading',
  profile: undefined,
  dialogOpen: false,
  setDialogOpen: (open) => set({ dialogOpen: open }),
}));

let client: Promise<SupabaseClient> | undefined;

/** Pruebas E2E: un cliente falso en `window.__oblicuaAuth` reemplaza al de Supabase. */
declare global {
  interface Window {
    __oblicuaAuth?: SupabaseClient;
  }
}

function supabase(): Promise<SupabaseClient> {
  client ??= (async () => {
    if (window.__oblicuaAuth) return window.__oblicuaAuth;
    const { createClient } = await import('@supabase/supabase-js');
    return createClient(AUTH_URL, AUTH_KEY, {
      auth: {
        // Clave propia: no se mezcla con la sesión de OBLICUA AI de otra pestaña u origen.
        storageKey: 'oblicua-canvas.sesion',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    });
  })();
  return client;
}

function profileOf(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): AccountProfile {
  const meta = user.user_metadata ?? {};
  const pick = (...keys: string[]) => {
    for (const key of keys) if (typeof meta[key] === 'string' && meta[key]) return meta[key];
    return undefined;
  };
  return {
    id: user.id,
    email: user.email ?? '',
    name: pick('full_name', 'name', 'nombre'),
    avatar: pick('avatar_url', 'picture'),
  };
}

const listeners = new Set<(profile: AccountProfile | undefined) => void>();

/** Avisa cuando se entra o se sale (para subir los documentos de este navegador, por ejemplo). */
export function onAccountChange(listener: (profile: AccountProfile | undefined) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let started = false;

/**
 * Lee la sesión guardada y sigue sus cambios. Si el editor se abrió volviendo de Google
 * (`?code=…`), termina el inicio de sesión y limpia la dirección.
 */
export async function startAccount(): Promise<void> {
  if (started) return;
  started = true;
  const hasCode = new URLSearchParams(window.location.search).has('code');
  const hadSession = (() => {
    try {
      return localStorage.getItem('oblicua-canvas.sesion') !== null;
    } catch {
      return false;
    }
  })();
  // Sin sesión guardada ni vuelta de Google, no hace falta cargar Supabase todavía.
  if (!hasCode && !hadSession && !window.__oblicuaAuth) {
    useAccount.setState({ status: 'signed-out' });
    return;
  }
  await listen();
}

let listening = false;

async function listen(): Promise<SupabaseClient> {
  const auth = await supabase();
  if (listening) return auth;
  listening = true;
  auth.auth.onAuthStateChange((_event, session) => {
    const previous = useAccount.getState().profile;
    const profile = session?.user ? profileOf(session.user) : undefined;
    useAccount.setState({ status: profile ? 'signed-in' : 'signed-out', profile });
    if (previous?.id !== profile?.id) for (const listener of listeners) listener(profile);
  });
  const { data } = await auth.auth.getSession();
  if (!data.session) useAccount.setState({ status: 'signed-out', profile: undefined });
  const url = new URL(window.location.href);
  if (url.searchParams.has('code')) {
    url.searchParams.delete('code');
    window.history.replaceState(null, '', url.toString());
  }
  return auth;
}

export class AccountError extends Error {
  override readonly name = 'AccountError';
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const auth = await listen();
  const { error } = await auth.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new AccountError(error.message);
}

/** Va a Google y vuelve al editor (la dirección tiene que estar permitida en Supabase). */
export async function signInWithGoogle(): Promise<void> {
  const auth = await listen();
  const back = new URL(window.location.href);
  back.hash = '';
  back.search = '';
  const { error } = await auth.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: back.toString() },
  });
  if (error) throw new AccountError(error.message);
}

export async function signOut(): Promise<void> {
  const auth = await supabase();
  await auth.auth.signOut();
}

/** Token de la sesión para el servidor de Oblicua Canvas, o `undefined` sin sesión. */
export async function accessToken(): Promise<string | undefined> {
  if (useAccount.getState().status !== 'signed-in') return undefined;
  const auth = await supabase();
  const { data } = await auth.auth.getSession();
  return data.session?.access_token;
}
