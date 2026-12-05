/** Utilidades para valores JSON. */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** Claves que nunca se copian desde datos externos (evitan contaminar prototipos). */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copia profunda de un valor JSON. */
export function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneJson) as T;
  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (!UNSAFE_KEYS.has(key)) copy[key] = cloneJson(item);
    }
    return copy as T;
  }
  return value;
}

/** Igualdad estructural de valores JSON (el orden de las claves no importa). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((item, i) => jsonEqual(item, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((key) => Object.hasOwn(b, key) && jsonEqual(a[key], b[key]));
  }
  return false;
}

/**
 * Vuelve a copiar en `parsed` los campos de `raw` que el esquema no conoce.
 * Zod descarta las claves desconocidas; esto las restaura para que un archivo de una
 * versión menor más nueva no pierda datos al abrirlo y guardarlo con esta versión.
 * Modifica `parsed` (que debe ser el resultado recién creado por Zod) y lo devuelve.
 */
export function restoreUnknownFields<T>(parsed: T, raw: unknown): T {
  if (Array.isArray(parsed) && Array.isArray(raw)) {
    for (let i = 0; i < parsed.length; i++) parsed[i] = restoreUnknownFields(parsed[i], raw[i]);
    return parsed;
  }
  if (isPlainObject(parsed) && isPlainObject(raw)) {
    const target: Record<string, unknown> = parsed;
    for (const [key, value] of Object.entries(raw)) {
      if (UNSAFE_KEYS.has(key)) continue;
      target[key] = Object.hasOwn(target, key)
        ? restoreUnknownFields(target[key], value)
        : cloneJson(value);
    }
  }
  return parsed;
}
