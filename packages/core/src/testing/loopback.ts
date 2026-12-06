import type { ChangeEvent, DocBackend, RemoteChange } from '../session/backend';

/**
 * Sincronización en memoria para tests: lo que una sesión cambia se entrega en el acto
 * a todas las demás conectadas al mismo hub. Simula varias personas sin red ni CRDT.
 */
export class LoopbackHub {
  private readonly peers = new Set<(change: RemoteChange) => void>();

  connect(): DocBackend {
    let deliver: ((change: RemoteChange) => void) | undefined;
    const peers = this.peers;
    return {
      pushLocal(event: ChangeEvent) {
        if (event.patches.length === 0) return;
        for (const peer of [...peers]) {
          if (peer === deliver) continue;
          peer((tx) => {
            for (const patch of event.patches) tx.apply(patch);
          });
        }
      },
      subscribe(onRemote) {
        deliver = onRemote;
        peers.add(onRemote);
        return () => {
          peers.delete(onRemote);
        };
      },
    };
  }
}
