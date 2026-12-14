import type { NodePropsOf, OblicuaFile, SceneNode } from '@oblicua-canvas/format';
import { parseOblicua } from '@oblicua-canvas/format';
import demoFile from '@oblicua-canvas/format/fixtures/demo.ocanvas.json';
import { loadLayoutEngine } from '@oblicua-canvas/layout';
import { fileFromLoro, loroFromFile } from '@oblicua-canvas/sync';
import type { LoroDoc } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import {
  AGENT_PRESENCE_KEY,
  approximateTextMeasurer,
  handleRoomMcp,
  type McpPermission,
} from './index';

/** Una sala simulada: el documento del servidor, que recibe los cambios del agente. */
function room(permission: McpPermission = 'write') {
  const parsed = parseOblicua(demoFile);
  if (!parsed.ok) throw new Error('El ejemplo no es válido');
  const server: LoroDoc = loroFromFile(parsed.file);
  const announced: Record<string, unknown>[] = [];
  let applied = 0;
  const options = {
    permission,
    snapshot: async () => server.export({ mode: 'snapshot' }),
    apply: async (update: Uint8Array) => {
      applied++;
      server.import(update);
    },
    announce: (_key: string, state: Record<string, unknown>) => {
      expect(_key).toBe(AGENT_PRESENCE_KEY);
      announced.push(state);
    },
    layoutEngine: () => loadLayoutEngine(),
  };
  let id = 1;
  const call = async (name: string, args: Record<string, unknown>) => {
    const response = (await handleRoomMcp(options, {
      jsonrpc: '2.0',
      id: id++,
      method: 'tools/call',
      params: { name, arguments: args },
    })) as {
      result: {
        isError?: boolean;
        content: { text: string }[];
        structuredContent?: { ids?: string[]; id?: string };
      };
    };
    return {
      text: response.result.content[0]?.text ?? '',
      isError: response.result.isError === true,
      ids: response.result.structuredContent?.ids ?? [],
      id: response.result.structuredContent?.id,
    };
  };
  const file = (): OblicuaFile => fileFromLoro(server);
  const find = (nodeId: string): SceneNode | undefined => {
    const walk = (nodes: readonly SceneNode[]): SceneNode | undefined => {
      for (const node of nodes) {
        if (node.id === nodeId) return node;
        const found = 'children' in node ? walk(node.children as SceneNode[]) : undefined;
        if (found) return found;
      }
      return undefined;
    };
    for (const page of file().document.children) {
      const found = walk(page.children);
      if (found) return found;
    }
    return undefined;
  };
  return { call, file, find, announced, applied: () => applied, server };
}

const portada = 'demo-pagina-portada';

describe('herramientas de edición', () => {
  it('create_nodes crea un marco con auto-layout y sus hijos, en un paso que llega a la sala', async () => {
    const r = room();
    const created = await r.call('create_nodes', {
      pageId: portada,
      nodes: [
        {
          type: 'frame',
          name: 'Tarjeta',
          x: 1000,
          y: 0,
          width: 320,
          fill: '#FFFFFF',
          cornerRadius: 16,
          layout: { mode: 'vertical', gap: 12, padding: 24, sizing: { vertical: 'hug' } },
          children: [
            { type: 'text', name: 'Título', text: 'Hola', fontSize: 24, fontWeight: 700 },
            { type: 'rectangle', name: 'Imagen', height: 120, sizing: { horizontal: 'fill' } },
          ],
        },
      ],
    });
    expect(created.text).toContain('frame "Tarjeta"');
    expect(created.isError).toBe(false);
    expect(r.applied()).toBe(1);

    const [frameId] = created.ids;
    const frame = r.find(frameId as string) as NodePropsOf<'frame'> & { children: SceneNode[] };
    expect(frame.transform).toEqual([1, 0, 0, 1, 1000, 0]);
    expect(frame.layout).toMatchObject({ mode: 'vertical', gap: 12, padding: { top: 24 } });
    const [title, image] = frame.children as [NodePropsOf<'text'>, NodePropsOf<'rectangle'>];
    // El texto toma un color que se lee sobre el blanco y una medida aproximada.
    expect(title.characters).toBe('Hola');
    expect(title.fills[0]).toMatchObject({ type: 'solid', color: { r: 0.07 } });
    expect(title.size.width).toBeGreaterThan(0);
    // El auto-layout acomodó a los hijos y el rectángulo llena el ancho.
    expect(title.transform[4]).toBe(24);
    expect(image.transform[5]).toBeGreaterThan(title.transform[5]);
    expect(image.size.width).toBe(320 - 48);
    expect(frame.size.height).toBeGreaterThan(120 + 48);

    // Con un alto pedido, el auto-layout queda fijo en ese eje (como en Figma).
    const fixed = await r.call('create_nodes', {
      nodes: [
        {
          type: 'frame',
          height: 44,
          layout: { mode: 'horizontal', padding: 8 },
          children: [{ type: 'text', text: 'Campo' }],
        },
      ],
    });
    const field = r.find(fixed.ids[0] as string) as NodePropsOf<'frame'>;
    expect(field.size.height).toBe(44);
    expect(field.layout?.sizing.vertical).toBe('fixed');

    // El agente aparece en la sala donde trabajó, con lo que creó elegido.
    expect(r.announced[0]).toMatchObject({
      name: 'Agente IA (MCP)',
      page: portada,
      selection: expect.arrayContaining([frameId]),
    });
  });

  it('si algo falla, no cambia nada', async () => {
    const r = room();
    const before = JSON.stringify(r.file());
    const failed = await r.call('create_nodes', {
      nodes: [{ type: 'rectangle' }, { type: 'ellipse', fill: 'rojo' }],
    });
    expect(failed.isError).toBe(true);
    expect(failed.text).toContain('"rojo" no es un color');
    const noChildren = await r.call('create_nodes', {
      nodes: [{ type: 'rectangle', children: [{ type: 'text' }] }],
    });
    expect(noChildren.isError).toBe(true);
    const invalid = await r.call('update_nodes', {
      updates: [{ id: 'demo-forma-7', props: { opacity: 7 } }],
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.text).toContain('opacity');
    expect(JSON.stringify(r.file())).toBe(before);
    expect(r.applied()).toBe(0);
  });

  it('update_nodes cambia posición, colores y texto, y vincula variables por nombre', async () => {
    const r = room();
    const result = await r.call('update_nodes', {
      updates: [
        { id: 'demo-texto-3', text: 'Nuevo nombre', fontSize: 40 },
        { id: 'demo-forma-7', x: 10, y: 20, rotation: 90, fill: ['#FF0000', '#00FF0080'] },
        { id: 'demo-forma-11', variables: { 'fills/0': 'Fondo' } },
      ],
    });
    expect(result.isError).toBe(false);
    const text = r.find('demo-texto-3') as NodePropsOf<'text'>;
    expect(text.characters).toBe('Nuevo nombre');
    expect(text.style.fontSize).toBe(40);
    const rect = r.find('demo-forma-7') as NodePropsOf<'rectangle'>;
    expect(rect.transform[4]).toBe(10);
    expect(rect.transform.slice(0, 4)).toEqual([0, 1, -1, 0]);
    expect(rect.fills).toHaveLength(2);
    expect(rect.fills[1]).toMatchObject({ color: { g: 1, a: 128 / 255 } });
    const bound = r.find('demo-forma-11') as { boundVariables?: Record<string, string> };
    const fondo = r.file().document.variables.find((variable) => variable.name === 'Fondo');
    expect(bound.boundVariables?.['fills/0']).toBe(fondo?.id);

    const missing = await r.call('update_nodes', {
      updates: [{ id: 'demo-forma-7', variables: { 'fills/0': 'No existe' } }],
    });
    expect(missing.isError).toBe(true);
  });

  it('mover, agrupar, borrar, instanciar y crear páginas', async () => {
    const r = room();
    const grouped = await r.call('group_nodes', {
      ids: ['demo-forma-5', 'demo-forma-6'],
      name: 'Formas',
    });
    expect(grouped.text).toContain('group "Formas"');
    const mixed = await r.call('group_nodes', { ids: ['demo-forma-7', 'demo-marco-10'] });
    expect(mixed.isError).toBe(true);

    await r.call('move_nodes', { ids: ['demo-forma-9'], parentId: 'demo-marco-10' });
    expect(r.file().document.children[1]?.children[0]?.id).toBe('demo-marco-10');
    const card = r.find('demo-marco-10') as { children: SceneNode[] };
    expect(card.children.at(-1)?.id).toBe('demo-forma-9');

    await r.call('delete_nodes', { ids: ['demo-forma-2'] });
    expect(r.find('demo-forma-2')).toBeUndefined();
    const page = await r.call('delete_nodes', { ids: [portada] });
    expect(page.isError).toBe(true);

    const instance = await r.call('create_instance', {
      componentId: 'demo-boton',
      pageId: portada,
      x: 50,
      y: 60,
      name: 'Botón de prueba',
    });
    expect(instance.text).toContain('instancia de "Botón"');
    const notComponent = await r.call('create_instance', { componentId: 'demo-forma-7' });
    expect(notComponent.isError).toBe(true);

    const board = await r.call('create_page', { name: 'Ideas', mode: 'whiteboard' });
    const created = r.file().document.children.find((p) => p.id === board.id);
    expect(created).toMatchObject({ name: 'Ideas', mode: 'whiteboard' });
  });

  it('con un enlace de solo ver no edita', async () => {
    const r = room('read');
    const denied = await r.call('create_nodes', { nodes: [{ type: 'rectangle' }] });
    expect(denied.isError).toBe(true);
    expect(r.applied()).toBe(0);
  });
});

describe('Pizarra, comentarios, prototipo y código (M3)', () => {
  it('crea notas y formas con texto en una pizarra y las conecta con un texto', async () => {
    const r = room();
    const board = await r.call('create_page', { name: 'Flujo', mode: 'whiteboard' });
    const page = r.file().document.children.find((p) => p.id === board.id);
    expect(page?.background).toMatchObject({ r: 0.965 });

    const shapes = await r.call('create_shapes_with_text', {
      pageId: board.id,
      shapes: [
        { text: '¿Tiene cuenta?', x: 0, y: 0, shape: 'diamond', fill: 'yellow' },
        { text: 'Entrar', x: 400, y: 0 },
      ],
    });
    expect(shapes.ids).toHaveLength(2);
    const [question, enter] = shapes.ids as [string, string];
    const linked = await r.call('connect', {
      connections: [{ from: question, to: enter, label: 'Sí' }],
    });
    expect(linked.isError).toBe(false);
    const connector = r.find(linked.ids[0] as string) as {
      type: string;
      start: { node?: string };
      end: { node?: string };
      children: { type: string; characters?: string }[];
    };
    expect(connector.type).toBe('connector');
    expect(connector.start.node).toBe(question);
    expect(connector.end.node).toBe(enter);
    expect(connector.children[0]?.characters).toBe('Sí');

    const notes = await r.call('create_stickies', {
      pageId: board.id,
      stickies: [{ text: 'Revisar el texto del botón', x: 0, y: 300, color: 'pink' }],
    });
    const sticky = r.find(notes.ids[0] as string) as {
      author: string;
      color: string;
      children: { characters?: string }[];
    };
    expect(sticky).toMatchObject({ author: 'Agente IA', color: 'pink' });
    expect(sticky.children[0]?.characters).toBe('Revisar el texto del botón');

    const crossPage = await r.call('connect', {
      connections: [{ from: question, to: 'demo-forma-7' }],
    });
    expect(crossPage.isError).toBe(true);
    expect(crossPage.text).toContain('misma página');
  });

  it('abre, responde y resuelve comentarios', async () => {
    const r = room();
    const opened = await r.call('add_comment', {
      nodeId: 'demo-marco-10',
      text: 'El título queda chico.',
    });
    expect(opened.isError).toBe(false);
    const listed = await r.call('get_comments', {});
    expect(listed.text).toContain('en "Local-first" [demo-marco-10]');
    expect(listed.text).toContain('Agente IA');
    const threadId = /Hilo \[([^\]]+)\]/.exec(listed.text)?.[1] as string;
    await r.call('reply_comment', { threadId, text: 'Listo, lo agrando.' });
    expect((await r.call('get_comments', {})).text).toContain('Listo, lo agrando.');
    await r.call('resolve_comment', { threadId });
    expect((await r.call('get_comments', {})).text).toBe('No hay comentarios abiertos.');
    expect((await r.call('get_comments', { includeResolved: true })).text).toContain('resuelto');
    const missing = await r.call('reply_comment', { threadId: 'nada', text: 'Hola' });
    expect(missing.isError).toBe(true);
  });

  it('get_prototype lista las interacciones', async () => {
    const r = room();
    await r.call('update_nodes', {
      updates: [
        {
          id: 'demo-marco-10',
          props: {
            interactions: [
              { trigger: 'click', action: { type: 'navigate', destination: 'demo-marco-14' } },
            ],
          },
        },
      ],
    });
    const prototype = await r.call('get_prototype', { pageId: 'demo-pagina-tarjetas' });
    expect(prototype.text).toContain('"Local-first" [demo-marco-10]');
    expect(prototype.text).toContain('clic → ir a "Formato abierto" [demo-marco-14]');
  });

  it('export_code y get_css', async () => {
    const r = room();
    const react = await r.call('export_code', { nodeId: 'demo-marco-10', target: 'react' });
    expect(react.text).toMatch(/### \w+\.tsx/);
    expect(react.text).toContain('export');
    const flutter = await r.call('export_code', { nodeId: 'demo-marco-10', target: 'flutter' });
    expect(flutter.text).toContain('```dart');
    const css = await r.call('get_css', { nodeId: 'demo-forma-11' });
    expect(css.text).toContain('.capa {');
    expect(css.text).toContain('width:');
    const page = await r.call('get_css', { nodeId: 'demo-pagina-portada' });
    expect(page.isError).toBe(true);
  });
});

describe('medida aproximada de textos', () => {
  const text = (props: Partial<NodePropsOf<'text'>>) =>
    ({
      characters: 'Hola mundo',
      autoResize: 'width-and-height',
      size: { width: 0, height: 0 },
      style: {
        fontFamily: 'Inter',
        fontWeight: 400,
        fontStyle: 'normal',
        fontSize: 20,
        lineHeight: { unit: 'auto' },
        letterSpacing: { unit: 'px', value: 0 },
      },
      ...props,
    }) as NodePropsOf<'text'>;

  it('crece con el texto y parte en líneas con ancho fijo', () => {
    const wide = approximateTextMeasurer.measure(text({}));
    expect(wide.width).toBeGreaterThan(80);
    expect(wide.height).toBe(25);
    const wrapped = approximateTextMeasurer.measure(
      text({ autoResize: 'height', size: { width: 60, height: 0 } }),
    );
    expect(wrapped.width).toBe(60);
    expect(wrapped.height).toBeGreaterThan(25);
    const lines = approximateTextMeasurer.measure(text({ characters: 'a\nb\nc' }));
    expect(lines.height).toBe(75);
  });
});
