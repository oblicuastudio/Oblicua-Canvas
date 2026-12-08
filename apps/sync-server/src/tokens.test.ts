import { describe, expect, it } from 'vitest';
import { createToken, verifyToken } from './tokens.ts';

const SECRET = 'secreto-de-prueba';

describe('tokens', () => {
  it('crea y verifica un token con su sala, permiso y vencimiento', async () => {
    const token = await createToken(SECRET, {
      roomId: 'sala-1',
      permission: 'write',
      expiresAt: 5000,
    });
    expect(token).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    await expect(verifyToken(SECRET, token, 1000)).resolves.toEqual({
      roomId: 'sala-1',
      permission: 'write',
      expiresAt: 5000,
    });
  });

  it('sin vencimiento no vence nunca', async () => {
    const token = await createToken(SECRET, { roomId: 'sala-1', permission: 'read' });
    await expect(verifyToken(SECRET, token, Number.MAX_SAFE_INTEGER)).resolves.toEqual({
      roomId: 'sala-1',
      permission: 'read',
    });
  });

  it('rechaza un token vencido', async () => {
    const token = await createToken(SECRET, {
      roomId: 'sala-1',
      permission: 'read',
      expiresAt: 5000,
    });
    await expect(verifyToken(SECRET, token, 4999)).resolves.not.toBeNull();
    await expect(verifyToken(SECRET, token, 5000)).resolves.toBeNull();
    await expect(verifyToken(SECRET, token, 9000)).resolves.toBeNull();
  });

  it('rechaza una firma alterada', async () => {
    const token = await createToken(SECRET, { roomId: 'sala-1', permission: 'read' });
    const [version, payload, signature] = token.split('.') as [string, string, string];
    const flipped = `${signature.slice(0, -2)}${signature.endsWith('AA') ? 'BB' : 'AA'}`;
    await expect(verifyToken(SECRET, `${version}.${payload}.${flipped}`)).resolves.toBeNull();
    await expect(verifyToken(SECRET, `${version}.${payload}.`)).resolves.toBeNull();
  });

  it('rechaza un contenido alterado aunque se conserve la firma (subir read a write)', async () => {
    const token = await createToken(SECRET, { roomId: 'sala-1', permission: 'read' });
    const [version, , signature] = token.split('.') as [string, string, string];
    const forged = btoa(JSON.stringify({ roomId: 'sala-1', permission: 'write' }))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    await expect(verifyToken(SECRET, `${version}.${forged}.${signature}`)).resolves.toBeNull();
  });

  it('rechaza un token de otro secreto', async () => {
    const token = await createToken(SECRET, { roomId: 'sala-1', permission: 'write' });
    await expect(verifyToken('otro-secreto', token)).resolves.toBeNull();
  });

  it('un token es de su sala: la sala que declara no se puede cambiar', async () => {
    const token = await createToken(SECRET, { roomId: 'sala-1', permission: 'write' });
    const other = await createToken(SECRET, { roomId: 'sala-2', permission: 'write' });
    const [version, payloadOther] = other.split('.') as [string, string];
    const [, , signature] = token.split('.') as [string, string, string];
    await expect(
      verifyToken(SECRET, `${version}.${payloadOther}.${signature}`),
    ).resolves.toBeNull();
    expect((await verifyToken(SECRET, other))?.roomId).toBe('sala-2');
  });

  it('rechaza lo que no tiene el formato', async () => {
    for (const bad of [
      '',
      'x',
      'v1.a',
      'v2.a.b',
      'v1.a.b.c',
      'v1..',
      'v1.%%%.%%%',
      'a'.repeat(5000),
    ]) {
      await expect(verifyToken(SECRET, bad)).resolves.toBeNull();
    }
  });

  it('rechaza un contenido firmado pero con forma inválida', async () => {
    const enc = (value: unknown) =>
      btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    for (const body of [
      { roomId: 1, permission: 'read' },
      { roomId: 'a', permission: 'admin' },
      [],
      null,
    ]) {
      const signed = `v1.${enc(body)}`;
      const signature = new Uint8Array(
        await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signed)),
      );
      const text = btoa(String.fromCharCode(...signature))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
      await expect(verifyToken(SECRET, `${signed}.${text}`)).resolves.toBeNull();
    }
  });

  it('no acepta un secreto vacío', async () => {
    await expect(createToken('', { roomId: 'a', permission: 'read' })).rejects.toThrow();
    await expect(verifyToken('', 'v1.a.b')).resolves.toBeNull();
  });
});
