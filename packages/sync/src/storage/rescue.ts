/**
 * Lo último que se hizo antes de cerrar la pestaña (ADR 0083). IndexedDB es asíncrono: si la
 * página se va en los 250 ms que espera el autoguardado, el navegador corta la escritura. Estos
 * cambios se anotan en `localStorage`, que es inmediato, y se suman al volver a abrir.
 */
export interface RescueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const keyOf = (docId: string) => `oblicua-canvas.pendiente.${docId}`;

/** El `localStorage` del navegador, si se puede usar. */
export function browserRescue(): RescueStorage | undefined {
  try {
    return (globalThis as { localStorage?: RescueStorage }).localStorage;
  } catch {
    return undefined;
  }
}

export function writeRescue(storage: RescueStorage, docId: string, update: Uint8Array): boolean {
  let binary = '';
  for (let i = 0; i < update.length; i += 0x8000) {
    binary += String.fromCharCode(...update.subarray(i, i + 0x8000));
  }
  try {
    storage.setItem(keyOf(docId), btoa(binary));
    return true;
  } catch {
    // No entra (unos 5 MB): queda lo que alcance a guardar IndexedDB.
    return false;
  }
}

export function readRescue(storage: RescueStorage, docId: string): Uint8Array | undefined {
  try {
    const text = storage.getItem(keyOf(docId));
    return text ? Uint8Array.from(atob(text), (char) => char.charCodeAt(0)) : undefined;
  } catch {
    return undefined;
  }
}

export function clearRescue(storage: RescueStorage, docId: string): void {
  try {
    storage.removeItem(keyOf(docId));
  } catch {
    // Sin acceso al almacenamiento no hay nada que borrar.
  }
}
