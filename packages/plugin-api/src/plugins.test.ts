import { createNode, createPage, type NodeId, Session, sequentialIds } from '@oblicua-canvas/core';
import { describe, expect, it } from 'vitest';
import { gridExample, renameExample } from './examples';
import { PluginApiHost, type PluginEnvironment } from './host';
import { bundleFromFiles, ManifestError, type PluginBundle, parseManifest } from './manifest';
import { PluginSandbox } from './sandbox';
import { buildPluginUiDocument, pluginUiCsp, readUiMessage } from './ui';

function session(): Session {
  return Session.create({ idGenerator: sequentialIds('n') });
}

function rect(s: Session, name: string, x = 0, y = 0): NodeId {
  return s.execute(createNode, {
    type: 'rectangle',
    props: { name, transform: [1, 0, 0, 1, x, y], size: { width: 10, height: 10 } },
    select: false,
  });
}

function bundle(code: string, extra: Record<string, unknown> = {}): PluginBundle {
  return {
    manifest: parseManifest({ id: 'test.plugin', name: 'Prueba', main: 'code.js', ...extra }),
    code,
  };
}

interface Events {
  notes: { message: string; error: boolean }[];
  logs: string[];
  toUi: unknown[];
  closed: (string | undefined)[];
}

function env(): Events & PluginEnvironment {
  const events: Events = { notes: [], logs: [], toUi: [], closed: [] };
  return {
    ...events,
    notify: (message, options) => {
      events.notes.push({ message, error: options.error === true });
    },
    log: (level, args) => {
      events.logs.push(`${level}: ${args.join(' ')}`);
    },
    postToUi: (message) => {
      events.toUi.push(message);
    },
    close: (message) => {
      events.closed.push(message);
    },
  };
}

describe('manifiesto', () => {
  it('valida y completa valores por defecto', () => {
    const manifest = parseManifest({ id: 'acme.grilla', name: 'Grilla', main: 'code.js' });
    expect(manifest).toMatchObject({ api: '1', access: 'page', network: [], version: '0.0.0' });
  });

  it('rechaza ids, rutas, API y dominios inválidos', () => {
    const base = { id: 'a.b', name: 'X', main: 'code.js' };
    expect(() => parseManifest({ ...base, id: 'Con Espacios' })).toThrow(ManifestError);
    expect(() => parseManifest({ ...base, main: '../fuera.js' })).toThrow(/relativa/);
    expect(() => parseManifest({ ...base, main: '/abs.js' })).toThrow(/relativa/);
    expect(() => parseManifest({ ...base, api: '2' })).toThrow(/API 2/);
    expect(() => parseManifest({ ...base, access: 'todo' })).toThrow(/access/);
    expect(() => parseManifest({ ...base, network: ['http://inseguro.com'] })).toThrow(/Dominio/);
    expect(() => parseManifest([])).toThrow(/objeto/);
    expect(parseManifest({ ...base, network: ['https://api.ejemplo.com'] }).network).toEqual([
      'https://api.ejemplo.com',
    ]);
  });

  it('arma el plugin a partir de sus archivos', () => {
    const files = new Map([
      ['manifest.json', JSON.stringify({ id: 'a.b', name: 'X', main: 'code.js', ui: 'ui.html' })],
      ['code.js', 'oblicua.closePlugin()'],
      ['ui.html', '<p>Hola</p>'],
    ]);
    expect(bundleFromFiles(files)).toMatchObject({
      code: 'oblicua.closePlugin()',
      ui: '<p>Hola</p>',
    });
    files.delete('ui.html');
    expect(() => bundleFromFiles(files)).toThrow(/ui.html/);
    expect(() => bundleFromFiles(new Map())).toThrow(/manifest.json/);
    expect(() => bundleFromFiles(new Map([['manifest.json', '{']]))).toThrow(/JSON/);
  });
});

describe('fachada sobre comandos', () => {
  it('cada turno es un solo paso del historial', () => {
    const s = session();
    const host = new PluginApiHost(s, bundle('').manifest);
    const id = host.turn(() => {
      const frame = host.call('create', ['frame', { name: 'Marco', x: 5, y: 6 }, {}]) as {
        id: string;
      };
      host.call('create', ['rectangle', { name: 'A', width: 20 }, { parent: frame.id }]);
      host.call('update', [frame.id, { name: 'Marco 2', height: 50 }]);
      return frame.id;
    });
    const frame = s.doc.require(id) as unknown as Record<string, unknown>;
    expect(frame.name).toBe('Marco 2');
    expect(frame.transform).toEqual([1, 0, 0, 1, 5, 6]);
    expect(frame.size).toEqual({ width: 100, height: 50 });
    const child = s.doc.require(s.doc.childrenOf(id)[0] as string) as unknown as Record<
      string,
      unknown
    >;
    expect(child.size).toEqual({ width: 20, height: 100 });
    expect(s.history.canUndo).toBe(true);
    s.undo();
    expect(s.doc.has(id)).toBe(false);
    expect(s.history.canUndo).toBe(false);
  });

  it('si el turno falla, no queda nada', () => {
    const s = session();
    const host = new PluginApiHost(s, bundle('').manifest);
    expect(() =>
      host.turn(() => {
        host.call('create', ['rectangle', {}, {}]);
        throw new Error('falla');
      }),
    ).toThrow('falla');
    expect(s.doc.childrenOf(s.currentPage)).toHaveLength(0);
  });

  it('devuelve copias con parent, children, x, y, width y height, sin pluginData', () => {
    const s = session();
    const a = rect(s, 'A', 3, 4);
    const host = new PluginApiHost(s, bundle('').manifest);
    const node = host.turn(() => host.call('getNode', [a])) as Record<string, unknown>;
    expect(node).toMatchObject({ id: a, name: 'A', parent: s.currentPage, x: 3, y: 4, width: 10 });
    expect(node.pluginData).toBeUndefined();
    expect(host.turn(() => host.call('getNode', ['no-existe']))).toBeNull();
  });

  it('busca, agrupa, mueve, desagrupa y borra', () => {
    const s = session();
    const a = rect(s, 'Botón A');
    const b = rect(s, 'Botón B');
    rect(s, 'Fondo');
    const host = new PluginApiHost(s, bundle('').manifest);
    host.turn(() => {
      const found = host.call('findAll', [{ nameContains: 'botón' }, null]) as { id: string }[];
      expect(found.map((n) => n.id)).toEqual([a, b]);
      expect(host.call('findAll', [{ type: 'rectangle', name: 'Fondo' }, null])).toHaveLength(1);
      const group = host.call('group', [[a, b], 'Botones']) as { id: string; name: string };
      expect(group.name).toBe('Botones');
      expect(host.call('getChildren', [group.id])).toHaveLength(2);
      host.call('move', [[a], s.currentPage, null]);
      expect(host.call('ungroup', [group.id])).toEqual([b]);
      host.call('remove', [b]);
    });
    expect(s.doc.has(b)).toBe(false);
    expect(s.doc.parentOf(a)).toBe(s.currentPage);
    expect(s.selection).toEqual([]);
  });

  it('guarda datos propios en cada nodo, separados por plugin', () => {
    const s = session();
    const a = rect(s, 'A');
    const host = new PluginApiHost(s, bundle('').manifest);
    host.turn(() => host.call('setPluginData', [a, 'color', 'rojo']));
    expect(s.doc.require(a).pluginData).toEqual({ 'test.plugin': { color: 'rojo' } });
    expect(host.turn(() => host.call('getPluginData', [a, 'color']))).toBe('rojo');
    expect(host.turn(() => host.call('getPluginDataKeys', [a]))).toEqual(['color']);
    host.turn(() => host.call('setPluginData', [a, 'color', '']));
    expect(s.doc.require(a).pluginData).toEqual({});
    expect(() => host.turn(() => host.call('setPluginData', [a, 'x', 3]))).toThrow(/texto/);
  });

  it('cambia la selección sin tocar la del usuario hasta que el plugin lo pide', () => {
    const s = session();
    const a = rect(s, 'A');
    const b = rect(s, 'B');
    s.select([a]);
    const host = new PluginApiHost(s, bundle('').manifest);
    host.turn(() => host.call('group', [[a, b], null]));
    expect(s.selection).toEqual([a]);
    host.turn(() => host.call('setSelection', [[b]]));
    expect(s.selection).toEqual([b]);
  });

  it('con acceso "page" no ve otras páginas ni las crea', () => {
    const s = session();
    const host = new PluginApiHost(s, bundle('').manifest);
    expect(() => host.turn(() => host.call('getPages', []))).toThrow(/access/);
    expect(() => host.turn(() => host.call('createPage', ['Otra']))).toThrow(/access/);
    const docHost = new PluginApiHost(s, bundle('', { access: 'document' }).manifest);
    const page = docHost.turn(() => docHost.call('createPage', ['Otra'])) as { id: string };
    const first = s.doc.pages()[0] as string;
    const a = rect(s, 'En la primera');
    docHost.turn(() => docHost.call('setCurrentPage', [page.id]));
    expect(s.currentPage).toBe(page.id);
    expect(s.doc.pageOf(a)).not.toBe(page.id);
    s.setCurrentPage(first);
    s.setCurrentPage(page.id);
    expect(() => host.turn(() => host.call('update', [a, { name: 'X' }]))).toThrow(/otra página/);
    expect(docHost.turn(() => docHost.call('getPages', []))).toHaveLength(2);
  });

  it('rechaza lo que no se puede', () => {
    const s = session();
    const host = new PluginApiHost(s, bundle('').manifest);
    expect(() => host.call('getNode', ['x'])).toThrow(/mientras corre/);
    expect(() => host.call('nada', [])).toThrow(/no existe/);
    expect(() => host.turn(() => host.call('create', ['page', {}, {}]))).toThrow(/No se puede/);
    expect(() => host.turn(() => host.call('create', ['rectangle', 3, {}]))).toThrow(/objeto/);
    expect(() => host.turn(() => host.call('create', ['rectangle', { x: 'a' }, {}]))).toThrow(
      /número/,
    );
    expect(() => host.turn(() => host.call('update', [s.doc.rootId, {}]))).toThrow();
    expect(() => host.turn(() => host.call('group', [[], null]))).toThrow(/al menos/);
    expect(() => host.turn(() => host.call('create', ['rectangle', { opacity: 7 }, {}]))).toThrow(
      /opacity/,
    );
    s.setReadOnly(true);
    expect(() => host.turn(() => host.call('create', ['rectangle', {}, {}]))).toThrow(/lectura/);
  });
});

describe('sandbox QuickJS', () => {
  it('corre un plugin sin interfaz (Renombrar en secuencia)', async () => {
    const s = session();
    const a = rect(s, 'Ítem', 0, 50);
    const b = rect(s, 'Ítem', 0, 0);
    s.select([a, b]);
    const events = env();
    const sandbox = await PluginSandbox.start(s, renameExample, events);
    expect(s.doc.require(b).name).toBe('Ítem 1');
    expect(s.doc.require(a).name).toBe('Ítem 2');
    expect(events.notes).toEqual([{ message: '2 capas renombradas', error: false }]);
    expect(events.closed).toEqual([undefined]);
    expect(sandbox.status).toBe('closed');
    s.undo();
    expect(s.doc.require(a).name).toBe('Ítem');
  });

  it('corre un plugin con interfaz (Grilla) y responde a sus mensajes', async () => {
    const s = session();
    const events = env();
    const sandbox = await PluginSandbox.start(s, gridExample, events);
    expect(sandbox.status).toBe('running');
    expect(s.doc.childrenOf(s.currentPage)).toHaveLength(0);
    sandbox.receiveUiMessage({ type: 'create', rows: 2, cols: 3, size: 10, gap: 5 });
    const [frame] = s.doc.childrenOf(s.currentPage);
    expect(s.doc.childrenOf(frame as string)).toHaveLength(6);
    expect(s.doc.require(frame as string)).toMatchObject({ size: { width: 40, height: 25 } });
    expect(s.selection).toEqual([frame]);
    expect(sandbox.status).toBe('closed');
    s.undo();
    expect(s.doc.childrenOf(s.currentPage)).toHaveLength(0);
  });

  it('corta un bucle infinito y deshace el turno', async () => {
    const s = session();
    const plugin = bundle(`
      oblicua.ui.onmessage = () => { oblicua.create('rectangle'); while (true) {} };
    `);
    const events = env();
    const sandbox = await PluginSandbox.start(s, plugin, events, { turnMs: 50 });
    sandbox.receiveUiMessage('vamos');
    expect(s.doc.childrenOf(s.currentPage)).toHaveLength(0);
    expect(events.notes.at(-1)).toEqual({
      message: 'El plugin tardó más de 50 ms y se detuvo',
      error: true,
    });
    expect(sandbox.status).toBe('running');
    sandbox.close();
  });

  it('si el código principal falla, no queda nada y el error sale', async () => {
    const s = session();
    await expect(
      PluginSandbox.start(s, bundle(`oblicua.create('rectangle'); throw new Error('mal');`)),
    ).rejects.toThrow('mal');
    expect(s.doc.childrenOf(s.currentPage)).toHaveLength(0);
    await expect(PluginSandbox.start(s, bundle(`oblicua.getNode(`))).rejects.toThrow();
  });

  it('los errores de la API llegan al plugin como excepciones que puede atrapar', async () => {
    const s = session();
    const events = env();
    await PluginSandbox.start(
      s,
      bundle(`
        try { oblicua.getPages(); } catch (e) { console.warn('atrapado', e.message); }
        console.log({ a: 1 }, oblicua.apiVersion, oblicua.pluginId);
        oblicua.closePlugin('listo');
      `),
      events,
    );
    expect(events.logs).toEqual([
      'warn: atrapado oblicua.getPages necesita "access": "document" en el manifiesto',
      'log: {"a":1} 1 test.plugin',
    ]);
    expect(events.closed).toEqual(['listo']);
  });

  it('no ve nada del editor: ni la función nativa ni objetos del navegador', async () => {
    const s = session();
    const events = env();
    await PluginSandbox.start(
      s,
      bundle(`
        console.log(typeof __oblicua_host, typeof globalThis.fetch, typeof setTimeout, typeof require);
        try { oblicua.foo = 1; } catch (e) { console.log('congelado'); }
        oblicua.closePlugin();
      `),
      events,
    );
    expect(events.logs).toEqual(['log: undefined undefined undefined undefined', 'log: congelado']);
  });

  it('avisa los cambios de selección y de página, y corre las promesas en el turno', async () => {
    const s = session();
    const a = rect(s, 'A');
    const events = env();
    const sandbox = await PluginSandbox.start(
      s,
      bundle(
        `
        oblicua.on('selectionchange', () => console.log('sel', oblicua.selection.length));
        oblicua.on('pagechange', (d) => console.log('página'));
        oblicua.on('close', () => console.log('adiós'));
        oblicua.ui.onmessage = async (m) => {
          await null;
          oblicua.create('ellipse', { name: m });
        };
      `,
        { access: 'document' },
      ),
      events,
    );
    s.select([a]);
    sandbox.receiveUiMessage('Elipse');
    expect(s.doc.childrenOf(s.currentPage).map((id) => s.doc.require(id).name)).toContain('Elipse');
    const page = s.doc.pages()[0] as string;
    s.execute(createPage, { name: 'Otra' });
    s.setCurrentPage(page);
    sandbox.close();
    expect(events.logs).toEqual([
      'log: sel 1',
      'log: página',
      'log: sel 0',
      'log: página',
      'log: sel 0',
      'log: adiós',
    ]);
    sandbox.receiveUiMessage('ya cerrado');
  });

  it('respeta el límite de memoria', async () => {
    const s = session();
    const events = env();
    const sandbox = await PluginSandbox.start(
      s,
      bundle(
        `oblicua.ui.onmessage = () => { const a = []; while (true) a.push(new Array(1e5).fill(1)); };`,
      ),
      events,
      { memoryBytes: 8 * 1024 * 1024, turnMs: 5000 },
    );
    sandbox.receiveUiMessage(null);
    expect(events.notes.at(-1)?.error).toBe(true);
    sandbox.close();
    // Con toda la suite en paralelo, llenar 8 MiB puede tardar más que los 5 s por defecto.
  }, 30_000);
});

describe('interfaz', () => {
  it('arma la CSP con los dominios del manifiesto', () => {
    const closed = parseManifest({ id: 'a.b', name: 'X', main: 'c.js' });
    expect(pluginUiCsp(closed)).toContain("connect-src 'none'");
    const open = parseManifest({
      id: 'a.b',
      name: 'X',
      main: 'c.js',
      network: ['https://api.ejemplo.com'],
    });
    expect(pluginUiCsp(open)).toContain('connect-src https://api.ejemplo.com');
    const doc = buildPluginUiDocument(open, '<p>Hola</p>');
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('<p>Hola</p>'));
    expect(doc).toContain("default-src 'none'");
  });

  it('lee solo mensajes con la forma { pluginMessage }', () => {
    expect(readUiMessage({ pluginMessage: 3 })).toEqual({ message: 3 });
    expect(readUiMessage({ otro: 3 })).toBeUndefined();
    expect(readUiMessage('texto')).toBeUndefined();
  });
});
