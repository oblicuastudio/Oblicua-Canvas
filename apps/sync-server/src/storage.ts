/**
 * Dónde se guarda cada sala. El servidor solo necesita cargar y guardar los bytes del snapshot
 * del documento; cada entorno aporta su implementación (archivos en Node, `state.storage` en un
 * Durable Object). Este módulo no usa APIs de Node para poder importarse desde un Worker.
 */

/** Guarda el estado persistente de una sala. `crdtType` es el identificador del protocolo (`%LOR`). */
export interface Storage {
  load(roomId: string, crdtType: string): Promise<Uint8Array | null>;
  save(roomId: string, crdtType: string, data: Uint8Array): Promise<void>;
}

/** Guardado en memoria: sirve para pruebas y para correr sin persistencia. */
export class MemoryStorage implements Storage {
  private readonly entries = new Map<string, Uint8Array>();

  load(roomId: string, crdtType: string): Promise<Uint8Array | null> {
    const data = this.entries.get(`${crdtType}${roomId}`);
    return Promise.resolve(data === undefined ? null : data.slice());
  }

  save(roomId: string, crdtType: string, data: Uint8Array): Promise<void> {
    this.entries.set(`${crdtType}${roomId}`, data.slice());
    return Promise.resolve();
  }
}
