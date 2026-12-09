/**
 * Puente con OBLICUA AI (ADR 0045). El MCP de OBLICUA no acepta pedidos desde el navegador
 * (no tiene CORS), así que el editor le habla a este servidor y este reenvía.
 *
 *   POST /api/oblicua           JSON-RPC `tools/call` de una herramienta permitida, con la
 *                               clave de la persona en `Authorization: Bearer obl_…`.
 *   GET  /api/oblicua/archivo   ?url=… descarga un resultado (solo URLs firmadas del
 *                               almacenamiento de OBLICUA), por si el navegador no puede.
 *
 * La clave no se guarda ni se registra: va en el pedido y se reenvía tal cual. El servidor no
 * agrega permisos: OBLICUA aplica sus créditos, topes y límites por clave.
 */

export const OBLICUA_MCP_URL = 'https://oblicua-ai.vercel.app/api/mcp';

/** Herramientas que el editor puede usar (sin audio, video ni 3D por ahora). */
export const OBLICUA_TOOLS: ReadonlySet<string> = new Set([
  'oblicua_saldo',
  'oblicua_modelos',
  'oblicua_estimar',
  'oblicua_generar_imagen',
  'oblicua_trabajo',
  'oblicua_trabajos',
  'oblicua_cancelar',
]);

const MAX_BODY_BYTES = 16 * 1024;
const MAX_FILE_BYTES = 60 * 1024 * 1024;
const KEY_PATTERN = /^Bearer obl_[A-Za-z0-9_-]{8,200}$/;

export interface OblicuaBridgeOptions {
  /** Dirección del MCP de OBLICUA (para pruebas o un entorno propio). */
  readonly url?: string;
  readonly fetch?: typeof fetch;
}

type Json = (status: number, body: unknown) => Response;

/** ¿Es una URL firmada del almacenamiento de OBLICUA (Supabase Storage)? */
export function isOblicuaFileUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.hostname.endsWith('.supabase.co') &&
    url.pathname.startsWith('/storage/v1/object/sign/') &&
    url.searchParams.has('token') &&
    url.port === ''
  );
}

export function createOblicuaBridge(
  options: OblicuaBridgeOptions,
  cors: Record<string, string>,
  json: Json,
) {
  const upstream = options.url ?? OBLICUA_MCP_URL;
  const fetcher = options.fetch ?? fetch;
  const fail = (status: number, error: string) => json(status, { error });

  async function call(request: Request): Promise<Response> {
    if (request.method !== 'POST') return fail(405, 'Método no permitido');
    const authorization = request.headers.get('Authorization') ?? '';
    if (!KEY_PATTERN.test(authorization)) {
      return fail(401, 'Falta la clave de OBLICUA AI (Authorization: Bearer obl_…)');
    }
    const length = Number(request.headers.get('Content-Length') ?? 0);
    if (length > MAX_BODY_BYTES) return fail(413, 'El pedido es demasiado grande');
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return fail(413, 'El pedido es demasiado grande');
    let body: { jsonrpc?: unknown; method?: unknown; params?: { name?: unknown } };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      return fail(400, 'El pedido no es JSON');
    }
    if (body?.jsonrpc !== '2.0' || body.method !== 'tools/call') {
      return fail(400, 'Solo se reenvían llamadas a herramientas (tools/call)');
    }
    const name = body.params?.name;
    if (typeof name !== 'string' || !OBLICUA_TOOLS.has(name)) {
      return fail(403, 'Esa herramienta de OBLICUA AI no está habilitada en el editor');
    }
    let response: Response;
    try {
      response = await fetcher(upstream, {
        method: 'POST',
        headers: {
          Authorization: authorization,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: text,
      });
    } catch {
      return fail(502, 'No se pudo conectar con OBLICUA AI');
    }
    const answer = await response.text();
    return new Response(answer, {
      status: response.status,
      headers: {
        ...cors,
        'Content-Type': response.headers.get('Content-Type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }

  async function file(request: Request, url: URL): Promise<Response> {
    if (request.method !== 'GET') return fail(405, 'Método no permitido');
    const target = url.searchParams.get('url') ?? '';
    if (!isOblicuaFileUrl(target)) return fail(400, 'Solo se descargan resultados de OBLICUA AI');
    let response: Response;
    try {
      response = await fetcher(target, { redirect: 'error' });
    } catch {
      return fail(502, 'No se pudo descargar el resultado');
    }
    if (!response.ok)
      return fail(response.status === 400 ? 410 : 502, 'El resultado venció o no existe');
    const size = Number(response.headers.get('Content-Length') ?? 0);
    if (size > MAX_FILE_BYTES) return fail(413, 'El resultado es demasiado grande');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_FILE_BYTES) return fail(413, 'El resultado es demasiado grande');
    return new Response(bytes, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': response.headers.get('Content-Type') ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      },
    });
  }

  return { call, file };
}
