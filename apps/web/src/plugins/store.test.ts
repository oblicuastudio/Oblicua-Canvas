import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TOAST_MS,
  dismissToast,
  MAX_TOASTS,
  pushToast,
  type RunningPlugin,
  usePlugins,
} from './store';

beforeEach(() => {
  vi.useFakeTimers();
  usePlugins.setState({ toasts: [], running: undefined });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('avisos', () => {
  it('se van solos a los 3 segundos', () => {
    pushToast('hola');
    expect(usePlugins.getState().toasts).toMatchObject([{ text: 'hola', error: false }]);
    vi.advanceTimersByTime(DEFAULT_TOAST_MS - 1);
    expect(usePlugins.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(usePlugins.getState().toasts).toHaveLength(0);
  });

  it('respetan el tiempo pedido y marcan los errores', () => {
    pushToast('mal', { error: true, timeout: 500 });
    expect(usePlugins.getState().toasts[0]?.error).toBe(true);
    vi.advanceTimersByTime(500);
    expect(usePlugins.getState().toasts).toHaveLength(0);
  });

  it('un tiempo inválido vale como el de siempre', () => {
    pushToast('a', { timeout: -5 });
    pushToast('b', { timeout: Number.NaN });
    vi.advanceTimersByTime(DEFAULT_TOAST_MS - 1);
    expect(usePlugins.getState().toasts).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(usePlugins.getState().toasts).toHaveLength(0);
  });

  it('descartan los más viejos si se acumulan', () => {
    for (let i = 0; i < MAX_TOASTS + 2; i++) pushToast(`aviso ${i}`);
    const texts = usePlugins.getState().toasts.map((toast) => toast.text);
    expect(texts).toHaveLength(MAX_TOASTS);
    expect(texts[0]).toBe('aviso 2');
  });

  it('se pueden descartar a mano', () => {
    const id = pushToast('x');
    dismissToast(id);
    expect(usePlugins.getState().toasts).toHaveLength(0);
  });
});

describe('plugin en ejecución', () => {
  const running = (token: number): RunningPlugin => ({
    token,
    manifest: {
      id: 'a.b',
      name: 'A',
      version: '1',
      api: '1',
      main: 'c.js',
      access: 'page',
      network: [],
    },
    width: 300,
    height: 400,
    visible: true,
    close: () => {},
  });

  it('solo cambia el tamaño o la visibilidad del plugin vigente', () => {
    usePlugins.getState().setRunning(running(2));
    usePlugins.getState().patchRunning(1, { width: 10 });
    expect(usePlugins.getState().running?.width).toBe(300);
    usePlugins.getState().patchRunning(2, { width: 260, visible: false });
    expect(usePlugins.getState().running).toMatchObject({
      width: 260,
      height: 400,
      visible: false,
    });
  });
});
