/**
 * Puente hacia el iframe de la interfaz de un plugin: lo que el plugin manda con
 * `oblicua.ui.postMessage` puede llegar antes de que el iframe termine de cargar, así que se
 * encola y se entrega en cuanto carga.
 */
export interface MessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

export class UiBridge {
  private target: MessageTarget | undefined;
  private loaded = false;
  private queue: unknown[] = [];

  /** Manda un mensaje a la interfaz (o lo guarda hasta que cargue). */
  post(message: unknown): void {
    if (this.target && this.loaded) this.deliver(message);
    else this.queue.push(message);
  }

  /** Conecta el iframe (su `contentWindow`); hasta `markLoaded` los mensajes esperan. */
  attach(target: MessageTarget | null): void {
    this.target = target ?? undefined;
    this.loaded = false;
  }

  /** El documento de la interfaz terminó de cargar: se entrega lo que esperaba. */
  markLoaded(): void {
    if (!this.target) return;
    this.loaded = true;
    const pending = this.queue;
    this.queue = [];
    for (const message of pending) this.deliver(message);
  }

  detach(): void {
    this.target = undefined;
    this.loaded = false;
  }

  private deliver(message: unknown): void {
    // El iframe tiene origen nulo (sandbox sin `allow-same-origin`): solo `'*'` llega.
    this.target?.postMessage({ pluginMessage: message }, '*');
  }
}
