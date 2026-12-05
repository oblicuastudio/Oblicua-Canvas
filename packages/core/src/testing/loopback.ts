import type { Patch } from '../model/patch';
import type { ChangeEvent, DocBackend } from '../session/backend';

/**
 * Sincronización en memoria para tests: lo que una sesión cambia se entrega en el acto
 * a todas las demás conectadas al mismo hub. Simula varias personas sin red ni CRDT.
 */
export class LoopbackHub {
  private readonly peers = new Set<(patches: readonly Patch[]) => void>();

  connect(): DocBackend {
    let deliver: ((patches: readonly Patch[]) => void) | undefined;
    const peers = this.peers;
    return {
      pushLocal(event: ChangeEvent) {
        if (event.patches.length === 0) return;
        for (const peer of [...peers]) if (peer !== deliver) peer(event.patches);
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
