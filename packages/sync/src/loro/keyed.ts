import { jsonEqual } from '@oblicua-canvas/format';
import {
  isContainer,
  type LoroMap,
  LoroMap as LoroMapClass,
  LoroMovableList,
  type Value,
} from 'loro-crdt';

/**
 * Propiedades guardadas como mapas por id en Loro (ADR 0046).
 *
 * En el formato y en el modelo, las variables, los estilos y las propiedades de componente son
 * listas o registros enteros. Si se guardaran como un solo valor de Loro, con dos personas
 * editando a la vez ganaría la última lista entera y se perdería lo del otro. Acá se guardan
 * como contenedores de Loro, con el último escritor ganando por elemento y por campo:
 *
 * - **Lista por id** (`keyed`): un `LoroMap` con `items` (un mapa por id, con un campo por
 *   clave) y `order` (una `LoroMovableList` de ids). Dos personas que agregan a la vez conservan
 *   las dos cosas, y cambiar el nombre de una variable no pisa sus valores.
 * - **Registro** (`record`): igual, pero con una entrada por clave en lugar de un elemento con
 *   `id` (un valor por modo, o una propiedad de componente por nombre). El orden de las claves
 *   se conserva, porque es el orden en que el panel muestra las propiedades.
 *
 * El modelo sigue mandando la lista entera en cada cambio; al escribir se compara con lo que
 * hay en Loro y se aplica solo la diferencia. Los documentos guardados antes de esto tienen la
 * lista como un valor común: se leen igual y se pasan a contenedor la primera vez que se
 * escriben.
 */
export type Shape =
  | { kind: 'keyed'; fields?: Readonly<Record<string, Shape>> }
  | { kind: 'record'; values?: Shape };

const ITEMS = 'items';
const ORDER = 'order';

/** Forma de cada propiedad guardada como contenedor, por nombre de propiedad. */
export const SHAPES: Readonly<Record<string, Shape>> = {
  variableCollections: { kind: 'keyed', fields: { modes: { kind: 'keyed' } } },
  variables: { kind: 'keyed', fields: { valuesByMode: { kind: 'record' } } },
  styles: { kind: 'keyed' },
  propertyDefinitions: { kind: 'record' },
};

// ── Lectura ────────────────────────────────────────────────────────────────────

function asMap(value: unknown): LoroMap | undefined {
  return isContainer(value) && value.kind() === 'Map' ? (value as LoroMap) : undefined;
}

function asMovableList(value: unknown): LoroMovableList | undefined {
  return isContainer(value) && value.kind() === 'MovableList'
    ? (value as LoroMovableList)
    : undefined;
}

/** Valor común de un campo: si quedó un contenedor donde no se espera, se lee como JSON. */
function plain(value: unknown): unknown {
  return isContainer(value) ? (value as { toJSON(): unknown }).toJSON() : value;
}

/** Claves de un contenedor, en orden: sin repetidas, sin borradas y con las huérfanas al final. */
function orderedKeys(container: LoroMap): string[] {
  const items = asMap(container.get(ITEMS));
  if (!items) return [];
  const present = new Set(items.keys());
  const seen = new Set<string>();
  const ids: string[] = [];
  const order = asMovableList(container.get(ORDER));
  for (const id of (order?.toArray() ?? []) as unknown[]) {
    if (typeof id !== 'string' || seen.has(id) || !present.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  // Un elemento sin lugar en el orden (no debería pasar) va al final, en un orden estable.
  for (const id of [...present].sort()) if (!seen.has(id)) ids.push(id);
  return ids;
}

/** Lee un valor guardado con una forma; si es un valor común (documento viejo), lo devuelve igual. */
export function readShaped(value: unknown, shape: Shape): unknown {
  const map = asMap(value);
  if (!map) return plain(value);
  const items = asMap(map.get(ITEMS));
  if (shape.kind === 'record') {
    const result: Record<string, unknown> = {};
    for (const key of orderedKeys(map)) {
      const raw = items?.get(key);
      result[key] = shape.values ? readShaped(raw, shape.values) : plain(raw);
    }
    return result;
  }
  return orderedKeys(map).map((id) => {
    const item = asMap(items?.get(id));
    const result: Record<string, unknown> = {};
    for (const key of item?.keys() ?? []) {
      const fieldShape = shape.fields?.[key];
      const raw = item?.get(key);
      result[key] = fieldShape ? readShaped(raw, fieldShape) : plain(raw);
    }
    return result;
  });
}

/** Valor de una propiedad de un mapa de datos de Loro, como la ve el modelo. */
export function readProp(data: LoroMap, key: string): unknown {
  const shape = SHAPES[key];
  const raw = data.get(key);
  if (raw === undefined) return undefined;
  return shape ? readShaped(raw, shape) : plain(raw);
}

/** Todas las propiedades de un mapa de datos de Loro, como las ve el modelo. */
export function readProps(data: LoroMap): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of data.keys()) {
    const value = readProp(data, key);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

// ── Escritura ──────────────────────────────────────────────────────────────────

/** Escribe una propiedad en un mapa de datos de Loro; las que tienen forma, solo la diferencia. */
export function writeProp(data: LoroMap, key: string, value: unknown): void {
  if (value === undefined) {
    data.delete(key);
    return;
  }
  const shape = SHAPES[key];
  if (shape && fits(value, shape)) writeShaped(data, key, value, shape);
  else data.set(key, value as Value);
}

/** Si el valor tiene la forma esperada (si no, se guarda como un valor común, como antes). */
function fits(value: unknown, shape: Shape): boolean {
  if (shape.kind === 'record') {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return false;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string' || ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}

/** Escribe `value` con su forma en `parent[key]`, creando el contenedor si hace falta. */
function writeShaped(parent: LoroMap, key: string, value: unknown, shape: Shape): void {
  let map = asMap(parent.get(key));
  if (!map) map = parent.setContainer(key, new LoroMapClass());
  if (shape.kind === 'record') writeRecord(map, value as Record<string, unknown>, shape);
  else writeKeyed(map, value as Record<string, unknown>[], shape);
}

/** Escribe un campo o entrada: con forma, recursivo; si no, solo si cambió. */
function writeEntry(map: LoroMap, key: string, value: unknown, shape: Shape | undefined): void {
  if (value === undefined) {
    if (map.get(key) !== undefined) map.delete(key);
  } else if (shape && fits(value, shape)) {
    writeShaped(map, key, value, shape);
  } else if (!jsonEqual(shape ? readShaped(map.get(key), shape) : plain(map.get(key)), value)) {
    map.set(key, value as Value);
  }
}

function itemsOf(map: LoroMap): LoroMap {
  return asMap(map.get(ITEMS)) ?? map.setContainer(ITEMS, new LoroMapClass());
}

function writeRecord(map: LoroMap, value: Record<string, unknown>, shape: Shape): void {
  const values = shape.kind === 'record' ? shape.values : undefined;
  const items = itemsOf(map);
  for (const key of items.keys()) if (!(key in value)) items.delete(key);
  // Una entrada `undefined` se borra (`writeEntry`) y no entra en el orden.
  for (const [key, entry] of Object.entries(value)) writeEntry(items, key, entry, values);
  writeOrder(
    map,
    Object.keys(value).filter((key) => value[key] !== undefined),
  );
}

function writeKeyed(map: LoroMap, list: Record<string, unknown>[], shape: Shape): void {
  const fields = shape.kind === 'keyed' ? shape.fields : undefined;
  const items = itemsOf(map);
  const keep = new Set(list.map((item) => item.id as string));

  // Elementos: se borran los que ya no están y se escriben, campo por campo, los demás.
  for (const id of items.keys()) if (!keep.has(id)) items.delete(id);
  for (const item of list) {
    const id = item.id as string;
    let target = asMap(items.get(id));
    if (!target) target = items.setContainer(id, new LoroMapClass());
    for (const key of target.keys()) if (!(key in item)) target.delete(key);
    for (const [key, field] of Object.entries(item)) writeEntry(target, key, field, fields?.[key]);
  }
  writeOrder(
    map,
    list.map((item) => item.id as string),
  );
}

/** Lleva la lista de claves del contenedor a `next` con la menor cantidad de cambios posible. */
function writeOrder(map: LoroMap, next: readonly string[]): void {
  const keep = new Set(next);
  let order = asMovableList(map.get(ORDER));
  if (!order) order = map.setContainer(ORDER, new LoroMovableList());
  const current = order.toArray() as unknown[];
  for (let i = current.length - 1; i >= 0; i--) {
    const id = current[i];
    // Fuera: lo que no es un id vigente y las repeticiones (queda la primera aparición).
    if (typeof id !== 'string' || !keep.has(id) || current.indexOf(id) !== i) {
      order.delete(i, 1);
      current.splice(i, 1);
    }
  }
  next.forEach((id, index) => {
    if (current[index] === id) return;
    const from = current.indexOf(id);
    if (from === -1) {
      order.insert(index, id);
      current.splice(index, 0, id);
    } else {
      order.move(from, index);
      current.splice(from, 1);
      current.splice(index, 0, id);
    }
  });
}
