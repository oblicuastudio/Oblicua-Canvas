/**
 * Código que corre dentro del sandbox antes que el plugin: arma el objeto `oblicua` y
 * `console` sobre la función nativa `__oblicua_host`, y después la esconde.
 */
export const PRELUDE = `
(() => {
  const host = globalThis.__oblicua_host;
  const pluginId = globalThis.__oblicua_plugin_id;
  delete globalThis.__oblicua_host;
  delete globalThis.__oblicua_plugin_id;

  const call = (name, ...args) => {
    const reply = JSON.parse(host(name, JSON.stringify(args)));
    if (reply.error !== undefined) throw new Error(reply.error);
    return reply.ok;
  };

  const EVENTS = ['selectionchange', 'pagechange', 'close'];
  const handlers = { selectionchange: [], pagechange: [], close: [] };
  let onmessage = null;

  const ui = Object.freeze({
    postMessage: (message) => call('ui.postMessage', message),
    resize: (width, height) => call('ui.resize', width, height),
    show: () => call('ui.show'),
    hide: () => call('ui.hide'),
    get onmessage() { return onmessage; },
    set onmessage(handler) {
      if (handler !== null && typeof handler !== 'function') {
        throw new TypeError('oblicua.ui.onmessage tiene que ser una función o null');
      }
      onmessage = handler;
    },
  });

  const checkEvent = (event, handler) => {
    if (!EVENTS.includes(event)) throw new Error('Evento desconocido: ' + String(event));
    if (typeof handler !== 'function') throw new TypeError('El manejador tiene que ser una función');
  };

  const oblicua = Object.freeze({
    apiVersion: '1',
    pluginId,
    getNode: (id) => call('getNode', id),
    getChildren: (id) => call('getChildren', id),
    findAll: (query, root) => call('findAll', query ?? {}, root ?? null),
    get currentPage() { return call('currentPage'); },
    getPages: () => call('getPages'),
    get selection() { return call('selection'); },
    getBounds: (id) => call('getBounds', id),
    getViewport: () => call('getViewport'),
    create: (type, props, options) => call('create', type, props ?? {}, options ?? {}),
    update: (id, props) => call('update', id, props),
    duplicate: (ids) => call('duplicate', ids),
    remove: (ids) => call('remove', ids),
    move: (ids, parent, index) => call('move', ids, parent, index ?? null),
    group: (ids, name) => call('group', ids, name ?? null),
    ungroup: (id) => call('ungroup', id),
    setSelection: (ids) => call('setSelection', ids),
    zoomToSelection: () => call('zoomToSelection'),
    createPage: (name) => call('createPage', name ?? null),
    setCurrentPage: (id) => call('setCurrentPage', id),
    getPluginData: (id, key) => call('getPluginData', id, key),
    setPluginData: (id, key, value) => call('setPluginData', id, key, value),
    getPluginDataKeys: (id) => call('getPluginDataKeys', id),
    notify: (message, options) => call('notify', String(message), options ?? {}),
    ui,
    on: (event, handler) => {
      checkEvent(event, handler);
      if (!handlers[event].includes(handler)) handlers[event].push(handler);
    },
    off: (event, handler) => {
      checkEvent(event, handler);
      handlers[event] = handlers[event].filter((h) => h !== handler);
    },
    closePlugin: (message) => call('closePlugin', message ?? null),
  });

  const format = (value) => {
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value); } catch { return String(value); }
  };
  const log = (level) => (...args) => call('console', level, args.map(format));
  const console = Object.freeze({
    log: log('log'),
    info: log('info'),
    warn: log('warn'),
    error: log('error'),
  });

  Object.defineProperty(globalThis, 'oblicua', { value: oblicua, enumerable: true });
  Object.defineProperty(globalThis, 'console', { value: console, enumerable: true });
  Object.defineProperty(globalThis, '__oblicua_dispatch', {
    value: (kind, json) => {
      const data = JSON.parse(json);
      if (kind === 'message') {
        if (onmessage !== null) onmessage(data);
        return;
      }
      for (const handler of [...(handlers[kind] ?? [])]) handler(data);
    },
  });
})();
`;
