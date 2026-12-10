import { describe, expect, it } from 'vitest';
import { captureUrl, normalizeAddress } from './actions';

describe('importar una página web', () => {
  it('completa la dirección como la escribe la gente', () => {
    expect(normalizeAddress('  oblicua-ai.vercel.app ')).toBe('https://oblicua-ai.vercel.app');
    expect(normalizeAddress('http://ejemplo.test/a')).toBe('http://ejemplo.test/a');
    expect(normalizeAddress('localhost:5173/inicio')).toBe('http://localhost:5173/inicio');
    expect(normalizeAddress('127.0.0.1:8080')).toBe('http://127.0.0.1:8080');
    expect(normalizeAddress('')).toBe('');
  });

  it('usa el servidor de sync por http', () => {
    expect(captureUrl('ws://localhost:8787')).toBe('http://localhost:8787/api/web/capturar');
    expect(captureUrl('wss://sync.oblicua.test/')).toBe(
      'https://sync.oblicua.test/api/web/capturar',
    );
  });
});
