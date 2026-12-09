import { describe, expect, it, vi } from 'vitest';
import { UiBridge } from './bridge';

const target = () => ({ postMessage: vi.fn() });

describe('UiBridge', () => {
  it('guarda lo que el plugin manda antes de que cargue la interfaz y lo entrega en orden', () => {
    const bridge = new UiBridge();
    const win = target();
    bridge.post({ n: 1 });
    bridge.attach(win);
    bridge.post({ n: 2 });
    expect(win.postMessage).not.toHaveBeenCalled();
    bridge.markLoaded();
    expect(win.postMessage.mock.calls).toEqual([
      [{ pluginMessage: { n: 1 } }, '*'],
      [{ pluginMessage: { n: 2 } }, '*'],
    ]);
  });

  it('con la interfaz cargada entrega al instante, y una sola vez', () => {
    const bridge = new UiBridge();
    const win = target();
    bridge.attach(win);
    bridge.markLoaded();
    bridge.post('hola');
    bridge.markLoaded();
    expect(win.postMessage).toHaveBeenCalledTimes(1);
    expect(win.postMessage).toHaveBeenCalledWith({ pluginMessage: 'hola' }, '*');
  });

  it('al desconectar, vuelve a esperar', () => {
    const bridge = new UiBridge();
    const win = target();
    bridge.attach(win);
    bridge.markLoaded();
    bridge.detach();
    bridge.post('x');
    expect(win.postMessage).not.toHaveBeenCalled();
    bridge.markLoaded();
    expect(win.postMessage).not.toHaveBeenCalled();
  });
});
