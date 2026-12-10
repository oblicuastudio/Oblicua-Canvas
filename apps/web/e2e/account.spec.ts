import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { collectErrors } from './helpers';

/**
 * Cuentas y documentos en la nube (H38, ADR 0055). En lugar de Supabase, la página usa un
 * cliente de prueba (`window.__oblicuaAuth`) que entrega tokens firmados con la clave de
 * `fixtures/cuenta-de-prueba.json`, en la que confía el servidor de las pruebas.
 */
const account = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures/cuenta-de-prueba.json'), 'utf8'),
) as { url: string; kid: string; privateKey: JsonWebKey };

const encode = (value: string | Uint8Array) =>
  Buffer.from(typeof value === 'string' ? value : Buffer.from(value)).toString('base64url');

async function sessionToken(userId: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'jwk',
    account.privateKey,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const head = encode(JSON.stringify({ alg: 'ES256', kid: account.kid, typ: 'JWT' }));
  const body = encode(
    JSON.stringify({
      sub: userId,
      email,
      iss: `${account.url}/auth/v1`,
      aud: 'authenticated',
      role: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${encode(new Uint8Array(signature))}`;
}

/** Cliente de Supabase de mentira: acepta una contraseña y recuerda la sesión. */
async function fakeAuth(context: BrowserContext, user: { id: string; email: string }) {
  const token = await sessionToken(user.id, user.email);
  await context.addInitScript(
    ({ token, user }) => {
      const KEY = 'oblicua-e2e.sesion';
      const listeners = new Set<(event: string, session: unknown) => void>();
      const read = () =>
        localStorage.getItem(KEY) ? JSON.parse(localStorage.getItem(KEY) as string) : null;
      const emit = () => {
        for (const listener of listeners) listener('SIGNED_IN', read());
      };
      (window as unknown as { __oblicuaAuth: unknown }).__oblicuaAuth = {
        auth: {
          onAuthStateChange(listener: (event: string, session: unknown) => void) {
            listeners.add(listener);
            setTimeout(() => listener('INITIAL_SESSION', read()), 0);
            return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
          },
          async getSession() {
            return { data: { session: read() }, error: null };
          },
          async signInWithPassword({ password }: { email: string; password: string }) {
            if (password !== 'clave-de-prueba') {
              return { data: {}, error: { message: 'Invalid login credentials' } };
            }
            localStorage.setItem(
              KEY,
              JSON.stringify({
                access_token: token,
                user: {
                  id: user.id,
                  email: user.email,
                  user_metadata: { full_name: 'Ana Prueba' },
                },
              }),
            );
            emit();
            return { data: {}, error: null };
          },
          async signOut() {
            localStorage.removeItem(KEY);
            emit();
            return { error: null };
          },
        },
      };
    },
    { token, user },
  );
}

async function signIn(page: Page) {
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Iniciar sesión' });
  await dialog.getByLabel('Mail').fill('ana@prueba.test');
  await dialog.getByLabel('Contraseña').fill('clave-de-prueba');
  await dialog.getByRole('button', { name: 'Entrar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cuenta de Ana Prueba' })).toBeVisible();
}

test('los archivos de este navegador suben a la cuenta y se abren desde otro', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const user = { id: crypto.randomUUID(), email: 'ana@prueba.test' };

  // Primera computadora: un diseño hecho sin sesión.
  const first = await browser.newContext();
  await fakeAuth(first, user);
  const page = await first.newPage();
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Celular/ }).click();
  await expect(page.getByRole('row', { name: 'iPhone 17 Pro' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
  await page.getByRole('button', { name: 'Oblicua Canvas' }).click();

  await signIn(page);
  await expect(page.getByText('Tus archivos están en la nube')).toBeVisible({ timeout: 20_000 });
  const card = page.getByRole('button', { name: /^Abrir / }).first();
  await expect(card.getByLabel('En la nube')).toBeVisible();
  errors.check();

  // Segunda computadora (otro navegador, sin nada guardado): el archivo está en la cuenta.
  const second = await browser.newContext();
  await fakeAuth(second, user);
  const other = await second.newPage();
  await other.goto('/');
  await expect(other.getByText('Todavía no hay archivos', { exact: false })).toBeVisible();
  await signIn(other);
  const cloudCard = other.getByRole('button', { name: /^Abrir / }).first();
  await expect(cloudCard.getByLabel('En la nube')).toBeVisible({ timeout: 20_000 });
  await cloudCard.click();
  await expect(other.getByRole('row', { name: 'iPhone 17 Pro' })).toBeVisible({ timeout: 20_000 });

  // Cerrar sesión deja de mostrar la cuenta.
  await other.getByRole('button', { name: 'Oblicua Canvas' }).click();
  await other.getByRole('button', { name: 'Cuenta de Ana Prueba' }).click();
  await other.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await expect(other.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();

  await first.close();
  await second.close();
});

test('avisa si la contraseña no coincide', async ({ browser }) => {
  const context = await browser.newContext();
  await fakeAuth(context, { id: crypto.randomUUID(), email: 'ana@prueba.test' });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Iniciar sesión' });
  await dialog.getByLabel('Mail').fill('ana@prueba.test');
  await dialog.getByLabel('Contraseña').fill('otra');
  await dialog.getByRole('button', { name: 'Entrar' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('El mail o la contraseña no coinciden.');
  await context.close();
});
