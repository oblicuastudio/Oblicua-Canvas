import { type LoroDoc, VersionVector } from 'loro-crdt';

type Message =
  /** Una pestaña que se abre anuncia su versión. */
  | { type: 'hello'; from: string; version: Uint8Array }
  /** Respuesta al saludo: lo que le falta a quien saludó, y la versión propia. */
  | { type: 'sync'; from: string; to: string; update: Uint8Array; version: Uint8Array }
  /** Cambios: los locales de cada pestaña, o lo que le falta a otra. */
  | { type: 'update'; from: string; to?: string; update: Uint8Array };

export interface TabSyncOptions {
  /** Implementación de BroadcastChannel (por defecto, la global). */
  BroadcastChannel?: typeof BroadcastChannel;
}

/**
 * Sincroniza un documento Loro entre pestañas del mismo navegador con BroadcastChannel.
 * Cada cambio local se difunde; una pestaña nueva saluda con su versión y las demás le
 * responden con lo que le falta (y ella les devuelve lo que les falta a ellas).
 */
export class TabSync {
  private readonly doc: LoroDoc;
  private readonly channel: BroadcastChannel;
  private readonly tabId: string;
  private readonly unsubscribe: () => void;
  private closed = false;

  constructor(docId: string, doc: LoroDoc, options: TabSyncOptions = {}) {
    const Channel = options.BroadcastChannel ?? globalThis.BroadcastChannel;
    this.doc = doc;
    this.tabId = doc.peerIdStr;
    this.channel = new Channel(`oblicua-canvas:documento:${docId}`);
    this.channel.onmessage = (event: MessageEvent<Message>) => this.receive(event.data);
    this.unsubscribe = doc.subscribeLocalUpdates((update) => {
      this.post({ type: 'update', from: this.tabId, update });
    });
    this.post({ type: 'hello', from: this.tabId, version: doc.oplogVersion().encode() });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.unsubscribe();
    this.channel.close();
  }

  private receive(message: Message): void {
    if (this.closed || message.from === this.tabId) return;
    if ('to' in message && message.to !== undefined && message.to !== this.tabId) return;
    switch (message.type) {
      case 'hello':
        this.post({
          type: 'sync',
          from: this.tabId,
          to: message.from,
          update: this.missingFor(message.version),
          version: this.doc.oplogVersion().encode(),
        });
        break;
      case 'sync':
        this.doc.import(message.update);
        this.post({
          type: 'update',
          from: this.tabId,
          to: message.from,
          update: this.missingFor(message.version),
        });
        break;
      case 'update':
        this.doc.import(message.update);
        break;
    }
  }

  private missingFor(version: Uint8Array): Uint8Array {
    return this.doc.export({ mode: 'update', from: VersionVector.decode(version) });
  }

  private post(message: Message): void {
    if (!this.closed) this.channel.postMessage(message);
  }
}
