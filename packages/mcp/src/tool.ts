import type { CommandContext, NodeId } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import type { CommentStore } from '@oblicua-canvas/sync';
import type { z } from 'zod';

/** Qué puede hacer el agente: lo dice el token del enlace con el que se conectó. */
export type McpPermission = 'read' | 'write';

/** Lo que una herramienta tiene a mano: el permiso y el documento de la sala. */
export interface ToolContext {
  readonly permission: McpPermission;
  /** El documento tal como está ahora en la sala. */
  file(): Promise<OblicuaFile>;
  /**
   * Hace un cambio como un solo paso (si algo falla, no cambia nada) y lo manda a la sala, donde
   * lo ven en vivo quienes tienen el archivo abierto (M2, ADR 0072).
   */
  edit<R>(body: (ctx: CommandContext) => R): Promise<EditOutcome<R>>;
  /** Cambia los comentarios de la sala (abrir hilos, responder, resolver) y lo manda a la sala. */
  comments<R>(body: (store: CommentStore) => R): Promise<R>;
  /** La imagen de una capa o una página (M4, ADR 0085), si el servidor tiene navegador. */
  screenshot?: ((nodeId: NodeId) => Promise<Screenshot>) | undefined;
}

export interface Screenshot {
  /** En base64. */
  readonly data: string;
  readonly mimeType: string;
}

export interface EditOutcome<R> {
  readonly result: R;
  /** Capas creadas o cambiadas. */
  readonly touched: readonly NodeId[];
  /** El documento después del cambio. */
  readonly file: OblicuaFile;
}

export interface ToolResult {
  /** Lo que lee el agente. */
  text: string;
  /** Los mismos datos en JSON, para clientes que los usan (`structuredContent`). */
  structured?: Record<string, unknown>;
  /** Imágenes que el agente ve junto al texto. */
  images?: readonly Screenshot[];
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
