import { create } from 'zustand';
import { accessToken, onAccountChange, signOut } from '../account/auth';
import { bridgeUrl } from './oblicua';

/**
 * IA gratis de Oblicua Canvas (ADR 0082): corregir textos y generar imágenes con la cuenta de
 * Canvas, sin créditos y con un tope por día. El servidor lleva los cupos y habla con los
 * modelos (Cloudflare Workers AI).
 */

export type TextAction =
  | 'corregir'
  | 'mejorar'
  | 'acortar'
  | 'formal'
  | 'cercano'
  | 'traducir-es'
  | 'traducir-en'
  | 'traducir-pt'
  | 'nombrar-es'
  | 'nombrar-en'
  | 'nombrar-pt';

/** Los mismos topes por pedido que aplica el servidor. */
export const MAX_TEXTS = 60;
export const MAX_CHARS = 8000;
export const MAX_PROMPT = 600;

export interface KindQuota {
  readonly tope: number;
  readonly quedan: number;
  readonly agotado?: 'persona' | 'app';
}
interface QuotaAnswer {
  readonly cupo: { readonly texto: KindQuota; readonly imagen: KindQuota };
  /** Cuándo se renueva, en milisegundos. */
  readonly renueva: number;
}

export type FreeAiCode =
  | 'sesion'
  | 'persona'
  | 'app'
  | 'apagada'
  | 'contenido'
  | 'modelo'
  | 'pedido'
  | 'conexion';

export class FreeAiError extends Error {
  override readonly name = 'FreeAiError';
  readonly code: FreeAiCode;
  constructor(code: FreeAiCode, message: string) {
    super(message);
    this.code = code;
  }
}

interface FreeAiState {
  quota: QuotaAnswer | undefined;
  /** El servidor no tiene la IA gratis, o está en pausa. */
  off: boolean;
}

export const useFreeAi = create<FreeAiState>(() => ({ quota: undefined, off: false }));

// Cada cuenta tiene su cupo.
onAccountChange(() => useFreeAi.setState({ quota: undefined }));

async function call(path: string, body?: unknown): Promise<Response> {
  const token = await accessToken();
  if (!token) throw new FreeAiError('sesion', 'Sin sesión');
  let response: Response;
  try {
    response = await fetch(`${bridgeUrl().replace(/\/api\/oblicua$/, '/api/ia')}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new FreeAiError('conexion', 'No se pudo conectar');
  }
  if (response.ok) return response;
  const { codigo, error } = (await response.json().catch(() => ({}))) as {
    codigo?: FreeAiCode;
    error?: string;
  };
  if (response.status === 401) void signOut();
  if (codigo === 'apagada') useFreeAi.setState({ off: true });
  // Se llegó a un tope: se vuelve a leer lo que queda.
  if (response.status === 429) void refreshQuota();
  // Un servidor anterior a la IA gratis contesta 404, sin código.
  const missing = response.status === 404 ? 'apagada' : 'modelo';
  if (missing === 'apagada') useFreeAi.setState({ off: true });
  throw new FreeAiError(codigo ?? missing, error ?? `Error ${response.status}`);
}

/** Lee lo que queda hoy. Si falla, el panel sigue y el error sale al usar la IA. */
export async function refreshQuota(): Promise<void> {
  try {
    const quota = (await (await call('')).json()) as QuotaAnswer;
    useFreeAi.setState({ quota, off: false });
  } catch {
    // El motivo (sin sesión, apagada) ya quedó en el estado.
  }
}

/** Devuelve los textos nuevos, en el mismo orden. */
export async function editTexts(action: TextAction, texts: readonly string[]): Promise<string[]> {
  const response = await call('/textos', { accion: action, textos: texts });
  const answer = (await response.json()) as QuotaAnswer & { textos: string[] };
  useFreeAi.setState({ quota: { cupo: answer.cupo, renueva: answer.renueva } });
  return answer.textos;
}

/** Una imagen JPEG de 1024 × 1024. */
export async function generateImage(prompt: string): Promise<Blob> {
  try {
    return await (await call('/imagen', { prompt })).blob();
  } finally {
    void refreshQuota();
  }
}

/** Los primeros textos que entran en un pedido. */
export function takeBatch<T extends { before: string }>(texts: readonly T[]): T[] {
  const batch: T[] = [];
  let chars = 0;
  for (const text of texts) {
    if (text.before.length > MAX_CHARS) continue;
    chars += text.before.length;
    if (batch.length >= MAX_TEXTS || chars > MAX_CHARS) break;
    batch.push(text);
  }
  return batch;
}
