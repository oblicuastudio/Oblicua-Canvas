/**
 * Cliente de OBLICUA AI (ADR 0045). Habla con el MCP de OBLICUA a través del servidor de
 * Oblicua Canvas (`/api/oblicua`), porque el MCP no acepta pedidos desde el navegador.
 *
 * La clave (`obl_…`) es de la persona: se guarda solo en este dispositivo si lo pide, y va en
 * cada pedido. Cada generación gasta créditos reales; el costo se estima antes.
 */
import { SYNC_URL } from '../collab/collab';

/** Dirección HTTP del servidor de Oblicua Canvas (la misma del servidor de sync). */
export function bridgeUrl(sync = SYNC_URL): string {
  const url = new URL(sync);
  if (url.protocol === 'ws:') url.protocol = 'http:';
  else if (url.protocol === 'wss:') url.protocol = 'https:';
  url.search = '';
  url.hash = '';
  return `${url.toString().replace(/\/$/, '')}/api/oblicua`;
}

export class OblicuaError extends Error {
  override readonly name = 'OblicuaError';
  /** 401: falta la clave o no vale. 0: no se pudo conectar. */
  readonly status: number;
  constructor(message: string, status = 200) {
    super(message);
    this.status = status;
  }
}

export interface Balance {
  readonly disponibles: number;
  readonly reservados?: number;
  readonly plan?: string;
  readonly clave?: { tope_diario: number; usados_hoy: number; quedan_hoy: number };
}

export interface Model {
  readonly id: string;
  readonly nombre: string;
  readonly conectado: boolean;
  readonly en_tu_plan?: boolean;
  readonly resoluciones?: readonly string[];
  readonly nota?: string;
}

export interface JobResult {
  readonly indice: number;
  readonly nombre?: string;
  readonly tipo?: string;
  readonly url: string;
}

export interface Job {
  readonly id: string;
  readonly estado: 'en_cola' | 'generando' | 'completado' | 'fallido' | 'cancelado' | string;
  readonly modelo?: string;
  readonly progreso?: string;
  readonly creditos?: number;
  readonly error?: string;
  readonly resultados?: readonly JobResult[];
  readonly aviso_modelo?: string;
}

export type ImageFormat = '1:1' | '16:9' | '9:16' | '4:5';

export interface ImageRequest {
  readonly prompt: string;
  readonly formato: ImageFormat;
  readonly variantes: number;
  readonly modelo?: string;
  readonly resolucion?: string;
  /** Variar un resultado anterior. */
  readonly desde_trabajo?: { trabajo_id: string; indice: number };
}

/** Lo que decide cada llamada: la clave y, en pruebas, `fetch` y la dirección. */
export interface OblicuaClientOptions {
  readonly key: string;
  readonly url?: string;
  readonly fetch?: typeof fetch;
}

let requestId = 0;

export class OblicuaClient {
  private readonly key: string;
  private readonly url: string;
  private readonly fetcher: typeof fetch;

  constructor(options: OblicuaClientOptions) {
    this.key = options.key.trim();
    this.url = options.url ?? bridgeUrl();
    this.fetcher = options.fetch ?? ((input, init) => fetch(input, init));
  }

  /** Llama una herramienta del MCP y devuelve su JSON. Los errores de OBLICUA salen como `OblicuaError`. */
  async tool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: ++requestId,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      });
    } catch {
      throw new OblicuaError('No se pudo conectar con el servidor de Oblicua Canvas', 0);
    }
    const text = await response.text();
    let body: {
      error?: string | { message?: string };
      result?: { content?: { type: string; text: string }[]; isError?: boolean };
    };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      throw new OblicuaError(
        `OBLICUA AI respondió algo inesperado (${response.status})`,
        response.status,
      );
    }
    if (body.error) {
      const message = typeof body.error === 'string' ? body.error : (body.error.message ?? '');
      throw new OblicuaError(message || `Error ${response.status}`, response.status);
    }
    const content = body.result?.content?.find((part) => part.type === 'text')?.text ?? '';
    if (body.result?.isError) throw new OblicuaError(content || 'OBLICUA AI no pudo hacerlo');
    try {
      return JSON.parse(content) as T;
    } catch {
      return content as T;
    }
  }

  balance(): Promise<Balance> {
    return this.tool('oblicua_saldo');
  }

  async imageModels(): Promise<Model[]> {
    const all = await this.tool<{ imagen?: Model[] }>('oblicua_modelos', { estudio: 'imagen' });
    return all.imagen ?? [];
  }

  async estimate(request: ImageRequest): Promise<{ creditos: number; modelo: string }> {
    const { modelo, ...ajustes } = request;
    return this.tool('oblicua_estimar', {
      estudio: 'imagen',
      ajustes,
      ...(modelo ? { modelo } : {}),
    });
  }

  /** Genera. `maxCredits` es lo que la persona aceptó gastar; `clave` evita cobrar dos veces. */
  generate(request: ImageRequest, maxCredits: number, clave: string): Promise<Job> {
    return this.tool('oblicua_generar_imagen', { ...request, max_creditos: maxCredits, clave });
  }

  job(id: string, waitSeconds = 0): Promise<Job> {
    return this.tool('oblicua_trabajo', { id, esperar_segundos: waitSeconds });
  }

  cancel(id: string): Promise<unknown> {
    return this.tool('oblicua_cancelar', { id });
  }

  /** Espera a que el trabajo termine (o falle), avisando el progreso. */
  async waitFor(id: string, onProgress?: (job: Job) => void, signal?: AbortSignal): Promise<Job> {
    for (;;) {
      if (signal?.aborted) throw new OblicuaError('Se canceló', 499);
      const job = await this.job(id, 20);
      onProgress?.(job);
      if (job.estado !== 'en_cola' && job.estado !== 'generando') return job;
    }
  }

  /**
   * Baja un resultado. Primero directo (las URLs firmadas suelen aceptar el navegador); si no se
   * puede, por el servidor de Oblicua Canvas.
   */
  async download(result: JobResult): Promise<Blob> {
    try {
      const direct = await this.fetcher(result.url);
      if (direct.ok) return await direct.blob();
    } catch {
      // CORS o red: se intenta por el servidor.
    }
    const viaBridge = await this.fetcher(
      `${this.url}/archivo?url=${encodeURIComponent(result.url)}`,
    );
    if (!viaBridge.ok)
      throw new OblicuaError('No se pudo descargar la imagen (¿venció?)', viaBridge.status);
    return viaBridge.blob();
  }
}

// ── Clave en el dispositivo ───────────────────────────────────────────────────

const KEY_STORAGE = 'oblicua-canvas.oblicua-ai.clave';

export function storedKey(): string | undefined {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? undefined;
  } catch {
    return undefined;
  }
}

export function rememberKey(key: string | undefined): void {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    // Sin almacenamiento: la clave dura lo que la pestaña.
  }
}

export const isKeyShaped = (value: string) => /^obl_[A-Za-z0-9_-]{8,200}$/.test(value.trim());
