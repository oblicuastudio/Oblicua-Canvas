import type { NodeId } from './model/patch';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const LENGTH = 12;

interface CryptoLike {
  getRandomValues<T extends Uint8Array>(array: T): T;
}

/**
 * Genera ids de 12 caracteres base62 (unos 71 bits aleatorios): únicos sin coordinar,
 * que es lo que hace falta para trabajar sin conexión, y cortos para no inflar archivos.
 */
export function createId(): NodeId {
  const crypto = (globalThis as { crypto?: CryptoLike }).crypto;
  if (!crypto) throw new Error('No hay generador aleatorio seguro (crypto.getRandomValues)');
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH * 2));
  let id = '';
  for (const byte of bytes) {
    // Se descartan los valores ≥ 248 para no sesgar la distribución (248 = 4 × 62).
    if (byte < 248) id += ALPHABET[byte % 62];
    if (id.length === LENGTH) return id;
  }
  return id.length === LENGTH ? id : id + createId().slice(id.length);
}

/** Generador determinista para tests y benchmarks: `n1`, `n2`, … */
export function sequentialIds(prefix = 'n'): () => NodeId {
  let counter = 0;
  return () => `${prefix}${++counter}`;
}
