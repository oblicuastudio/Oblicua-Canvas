/**
 * MCP sobre HTTP (Streamable HTTP), sin estado y con respuestas JSON: lo justo para que un
 * agente se conecte, liste las herramientas y las llame. No usa el SDK oficial (ADR 0071): así
 * corre igual en Cloudflare Workers y en Node, sin dependencias.
 *
 * Especificación: https://modelcontextprotocol.io/specification
 */
import { z } from 'zod';
import type { McpTool, ToolContext } from './tool';
import { McpToolError } from './tool';

/** Versiones del protocolo que entiende este servidor, de la más nueva a la más vieja. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

export interface ServerInfo {
  name: string;
  title: string;
  version: string;
  /** Indicaciones para el agente: qué es el servidor y cómo conviene usarlo. */
  instructions: string;
}

export interface McpServerOptions {
  info: ServerInfo;
  tools: readonly McpTool[];
  context: ToolContext;
}

type JsonRpcId = string | number;

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/** Códigos de error de JSON-RPC. */
export const RpcError = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

const Request = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const CallParams = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

/** Herramientas que puede usar quien tiene el permiso del contexto. */
export function availableTools(tools: readonly McpTool[], context: ToolContext): McpTool[] {
  return tools.filter((tool) => tool.readOnly || context.permission === 'write');
}

/** La descripción de una herramienta para `tools/list`. */
function describe(tool: McpTool): Record<string, unknown> {
  const schema = z.toJSONSchema(tool.input, { io: 'input' }) as Record<string, unknown>;
  delete schema.$schema;
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: schema,
    annotations: {
      title: tool.title,
      readOnlyHint: tool.readOnly,
      destructiveHint: tool.destructive ?? false,
      idempotentHint: tool.readOnly,
      openWorldHint: false,
    },
  };
}

function zodMessage(error: z.ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ` : '') + issue.message)
    .join('; ');
}

async function callTool(
  options: McpServerOptions,
  params: Record<string, unknown> | undefined,
): Promise<unknown> {
  const call = CallParams.safeParse(params ?? {});
  if (!call.success) throw new RpcFailure(RpcError.invalidParams, zodMessage(call.error));
  const tool = options.tools.find((candidate) => candidate.name === call.data.name);
  if (tool === undefined) {
    throw new RpcFailure(RpcError.invalidParams, `No existe la herramienta ${call.data.name}`);
  }
  // Un error de la herramienta va en el resultado (isError), para que el agente lo lea y corrija.
  const fail = (message: string) => ({ content: [{ type: 'text', text: message }], isError: true });
  if (!tool.readOnly && options.context.permission !== 'write') {
    return fail('El enlace solo permite ver: pedí uno de "Puede editar" para hacer cambios.');
  }
  const args = tool.input.safeParse(call.data.arguments ?? {});
  if (!args.success) return fail(`Argumentos inválidos: ${zodMessage(args.error)}`);
  try {
    const result = await tool.run(args.data, options.context);
    return {
      content: [
        { type: 'text', text: result.text },
        ...(result.images ?? []).map((image) => ({ type: 'image', ...image })),
      ],
      ...(result.structured === undefined ? {} : { structuredContent: result.structured }),
    };
  } catch (error) {
    if (error instanceof McpToolError) return fail(error.message);
    throw error;
  }
}

class RpcFailure extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

async function dispatch(
  options: McpServerOptions,
  method: string,
  params: Record<string, unknown> | undefined,
): Promise<unknown> {
  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion;
      const protocolVersion = PROTOCOL_VERSIONS.find((version) => version === requested);
      return {
        protocolVersion: protocolVersion ?? PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: options.info.name,
          title: options.info.title,
          version: options.info.version,
        },
        instructions: options.info.instructions,
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: availableTools(options.tools, options.context).map(describe) };
    case 'tools/call':
      return callTool(options, params);
    default:
      throw new RpcFailure(RpcError.methodNotFound, `Método desconocido: ${method}`);
  }
}

async function handleOne(
  options: McpServerOptions,
  message: unknown,
): Promise<JsonRpcResponse | null> {
  const parsed = Request.safeParse(message);
  if (!parsed.success) {
    const id = (message as { id?: unknown } | null)?.id;
    return {
      jsonrpc: '2.0',
      id: typeof id === 'string' || typeof id === 'number' ? id : null,
      error: { code: RpcError.invalidRequest, message: 'Pedido JSON-RPC inválido' },
    };
  }
  const { id, method, params } = parsed.data;
  // Notificaciones (sin id): no llevan respuesta.
  if (id === undefined) return null;
  try {
    return { jsonrpc: '2.0', id, result: await dispatch(options, method, params) };
  } catch (error) {
    if (error instanceof RpcFailure) {
      return { jsonrpc: '2.0', id, error: { code: error.code, message: error.message } };
    }
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: RpcError.internal,
        message: error instanceof Error ? error.message : 'Error interno',
      },
    };
  }
}

/**
 * Atiende el cuerpo de un POST: un mensaje JSON-RPC (o una lista, como en la versión
 * 2025-03-26). Devuelve la respuesta, o `null` cuando solo llegaron notificaciones o
 * respuestas (el transporte contesta entonces 202 sin cuerpo).
 */
export async function handleMcpMessage(
  options: McpServerOptions,
  body: unknown,
): Promise<unknown | null> {
  if (Array.isArray(body)) {
    if (body.length === 0) {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: RpcError.invalidRequest, message: 'Lista vacía' },
      };
    }
    const responses = (await Promise.all(body.map((item) => handleOne(options, item)))).filter(
      (response) => response !== null,
    );
    return responses.length > 0 ? responses : null;
  }
  // Una respuesta del cliente (a un pedido del servidor): este servidor no pide nada.
  if (typeof body === 'object' && body !== null && !('method' in body) && 'id' in body) return null;
  return handleOne(options, body);
}

/** Respuesta a un cuerpo que no es JSON. */
export function parseErrorResponse(): JsonRpcResponse {
  return { jsonrpc: '2.0', id: null, error: { code: RpcError.parse, message: 'JSON inválido' } };
}
