import { parseOblicua } from '@oblicua-canvas/format';
import demoFile from '@oblicua-canvas/format/fixtures/demo.ocanvas.json';
import { loroFromFile } from '@oblicua-canvas/sync';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  defineTool,
  handleMcpMessage,
  handleRoomMcp,
  type McpPermission,
  PROTOCOL_VERSIONS,
  READ_TOOLS,
  RpcError,
  SERVER_INFO,
  TOOLS,
} from './index';

const demo = (() => {
  const parsed = parseOblicua(demoFile);
  if (!parsed.ok) throw new Error('El ejemplo no es válido');
  const doc = loroFromFile(parsed.file);
  const snapshot = doc.export({ mode: 'snapshot' });
  doc.free();
  return snapshot;
})();

let nextId = 1;
async function rpc(
  method: string,
  params?: Record<string, unknown>,
  permission: McpPermission = 'read',
  snapshot: Uint8Array = demo,
) {
  const response = (await handleRoomMcp(
    { permission, snapshot: async () => snapshot },
    { jsonrpc: '2.0', id: nextId++, method, ...(params ? { params } : {}) },
  )) as { result?: Record<string, unknown>; error?: { code: number; message: string } };
  return response;
}

async function call(name: string, args: Record<string, unknown> = {}, snapshot = demo) {
  const { result } = await rpc('tools/call', { name, arguments: args }, 'read', snapshot);
  const content = result?.content as { type: string; text: string }[];
  return {
    text: content[0]?.text ?? '',
    isError: result?.isError === true,
    structured: result?.structuredContent as Record<string, unknown> | undefined,
  };
}

describe('protocolo MCP', () => {
  it('initialize acuerda la versión pedida, o la más nueva si no la conoce', async () => {
    const known = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    expect(known.result).toMatchObject({
      protocolVersion: '2025-06-18',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'oblicua-canvas' },
    });
    expect(known.result?.instructions).toBe(SERVER_INFO.instructions);
    const unknown = await rpc('initialize', { protocolVersion: '1999-01-01' });
    expect(unknown.result?.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it('lista las herramientas de lectura con su esquema de argumentos', async () => {
    const { result } = await rpc('tools/list');
    const tools = result?.tools as {
      name: string;
      inputSchema: { type: string };
      annotations: { readOnlyHint: boolean };
    }[];
    // Con un enlace de solo ver, solo las que leen (también comentarios, prototipo y código).
    expect(tools.map((tool) => tool.name)).toEqual(
      TOOLS.filter((tool) => tool.readOnly).map((tool) => tool.name),
    );
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        ...READ_TOOLS.map((tool) => tool.name),
        'get_comments',
        'export_code',
      ]),
    );
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
  });

  it('responde ping, rechaza métodos desconocidos y no contesta notificaciones', async () => {
    expect((await rpc('ping')).result).toEqual({});
    expect((await rpc('resources/list')).error?.code).toBe(RpcError.methodNotFound);
    const notification = await handleRoomMcp(
      { permission: 'read', snapshot: async () => demo },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
    );
    expect(notification).toBeNull();
    const invalid = (await handleRoomMcp(
      { permission: 'read', snapshot: async () => demo },
      { id: 3, method: 'ping' },
    )) as { id: number; error: { code: number } };
    expect(invalid).toMatchObject({ id: 3, error: { code: RpcError.invalidRequest } });
  });

  it('atiende una lista de mensajes y omite las notificaciones', async () => {
    const responses = (await handleRoomMcp({ permission: 'read', snapshot: async () => demo }, [
      { jsonrpc: '2.0', id: 'a', method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 'b', method: 'ping' },
    ])) as { id: string }[];
    expect(responses.map((response) => response.id)).toEqual(['a', 'b']);
  });

  it('una herramienta que edita no aparece ni corre con un enlace de solo ver', async () => {
    const write = defineTool({
      name: 'touch',
      title: 'Tocar',
      description: 'Prueba',
      input: z.object({}),
      readOnly: false,
      run: () => ({ text: 'hecho' }),
    });
    const options = (permission: McpPermission) => ({
      info: SERVER_INFO,
      tools: [write],
      context: {
        permission,
        file: async () => Promise.reject(new Error('no')),
        edit: async () => Promise.reject(new Error('no')),
        comments: async () => Promise.reject(new Error('no')),
      },
    });
    const list = (await handleMcpMessage(options('read'), {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    })) as { result: { tools: unknown[] } };
    expect(list.result.tools).toEqual([]);
    const denied = (await handleMcpMessage(options('read'), {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'touch' },
    })) as { result: { isError: boolean; content: { text: string }[] } };
    expect(denied.result.isError).toBe(true);
    expect(denied.result.content[0]?.text).toContain('Puede editar');
    const allowed = (await handleMcpMessage(options('write'), {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'touch' },
    })) as { result: { content: { text: string }[] } };
    expect(allowed.result.content[0]?.text).toBe('hecho');
  });

  it('los argumentos inválidos y las herramientas que no existen se avisan', async () => {
    const bad = await call('get_tree', { depth: 99 });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('depth');
    const missing = await rpc('tools/call', { name: 'nada' });
    expect(missing.error?.code).toBe(RpcError.invalidParams);
  });
});

describe('herramientas de lectura', () => {
  it('get_document resume las páginas', async () => {
    const { text, structured } = await call('get_document');
    expect(text).toContain('"Tarjetas" [demo-pagina-tarjetas] · Diseño');
    expect(structured).toMatchObject({ components: 1, variables: 2, collections: 1 });
  });

  it('get_tree muestra una línea por capa y corta en la profundidad pedida', async () => {
    const shallow = await call('get_tree', { pageId: 'demo-pagina-portada', depth: 1 });
    expect(shallow.text).toContain('- frame "Portada" [demo-marco-1]');
    expect(shallow.text).toContain('hijos sin mostrar');
    expect(shallow.text).not.toContain('demo-texto-3');
    const deep = await call('get_tree', { nodeId: 'demo-marco-1', depth: 2 });
    expect(deep.text).toContain('  - text "Marca" [demo-texto-3]');
    expect(deep.text).toContain('texto: "Oblicua Canvas"');
    const unknown = await call('get_tree', { nodeId: 'no-existe' });
    expect(unknown.isError).toBe(true);
  });

  it('get_nodes trae las propiedades con los hijos resumidos', async () => {
    const { structured } = await call('get_nodes', { ids: ['demo-boton', 'falta'] });
    const [button] = (structured?.nodes ?? []) as Record<string, unknown>[];
    expect(button).toMatchObject({
      id: 'demo-boton',
      type: 'component',
      page: { id: 'demo-pagina-fase-2' },
      parent: null,
    });
    expect(button?.children).toEqual([
      { id: 'demo-boton-fondo', type: 'rectangle', name: 'Fondo' },
      { id: 'demo-boton-etiqueta', type: 'text', name: 'Etiqueta' },
    ]);
    expect(structured?.missing).toEqual(['falta']);
  });

  it('find_nodes busca por tipo, por nombre y por texto', async () => {
    const instances = await call('find_nodes', { type: 'instance' });
    expect(instances.text).toContain('2 capas');
    expect(instances.text).toContain('instancia de "Botón"');
    const titles = await call('find_nodes', {
      nameContains: 'titulo',
      pageId: 'demo-pagina-tarjetas',
    });
    expect(titles.text).toContain('3 capas');
    const text = await call('find_nodes', { text: 'oblicua canvas' });
    expect(text.text).toContain('Portada / Portada › text "Marca"');
    expect((await call('find_nodes', { name: 'Nada así' })).text).toBe(
      'No hay capas que coincidan.',
    );
  });

  it('get_components, get_variables y get_styles', async () => {
    const components = await call('get_components');
    expect(components.text).toContain('componente "Botón" [demo-boton]');
    expect(components.text).toContain('2 instancias');
    const variables = await call('get_variables');
    expect(variables.text).toMatch(/color "Fondo" \[[^\]]+\] · .*#/);
    expect((await call('get_styles')).text).toBe('El documento no tiene estilos.');
  });

  it('una sala sin documento se avisa', async () => {
    const empty = await call('get_document', {}, new Uint8Array());
    expect(empty.isError).toBe(true);
    expect(empty.text).toContain('todavía no tiene un documento');
  });
});
