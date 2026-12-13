import type { OblicuaFile } from '@oblicua-canvas/format';
import type { z } from 'zod';

/** Qué puede hacer el agente: lo dice el token del enlace con el que se conectó. */
export type McpPermission = 'read' | 'write';

/** Lo que una herramienta tiene a mano: el permiso y el documento de la sala. */
export interface ToolContext {
  readonly permission: McpPermission;
  /** El documento tal como está ahora en la sala. */
  file(): Promise<OblicuaFile>;
}

export interface ToolResult {
  /** Lo que lee el agente. */
  text: string;
  /** Los mismos datos en JSON, para clientes que los usan (`structuredContent`). */
  structured?: Record<string, unknown>;
}

export interface McpTool<Args = unknown> {
  name: string;
  title: string;
  description: string;
  input: z.ZodType<Args>;
  /** Solo lee: aparece también con un enlace de "Puede ver". */
  readOnly: boolean;
  /** Puede borrar o pisar algo. */
  destructive?: boolean;
  run(args: Args, context: ToolContext): Promise<ToolResult> | ToolResult;
}

/** Un error que el agente tiene que leer (y que puede corregir). */
export class McpToolError extends Error {
  override readonly name = 'McpToolError';
}

/** Ayuda a tipar una herramienta con sus argumentos. */
export function defineTool<Args>(tool: McpTool<Args>): McpTool {
  return tool as unknown as McpTool;
}
