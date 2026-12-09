/**
 * Sandbox de plugins: QuickJS compilado a WebAssembly (ADR 0043).
 *
 * El código del plugin corre en otra máquina virtual, sin acceso al DOM, a la red ni a los
 * objetos del editor. Lo único que ve es el objeto `oblicua` (y `console`), que llama al editor
 * por una sola función nativa con argumentos JSON. Cada turno tiene un presupuesto de tiempo
 * (se interrumpe al vencer) y la máquina, un límite de memoria.
 */
import variant from '@jitl/quickjs-wasmfile-release-sync';
import type { Session } from '@oblicua-canvas/core';
import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSRuntime,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import { PluginApiHost, type PluginEnvironment } from './host';
import type { PluginBundle } from './manifest';
import { PRELUDE } from './prelude';

let modulePromise: Promise<QuickJSWASMModule> | undefined;

/**
 * Carga QuickJS una sola vez. En el navegador hay que pasar la URL del `.wasm`
 * (`@jitl/quickjs-wasmfile-release-sync/wasm`); en Node se encuentra solo.
 */
export function loadQuickJs(options: { wasmLocation?: string } = {}): Promise<QuickJSWASMModule> {
  modulePromise ??= newQuickJSWASMModuleFromVariant(
    options.wasmLocation === undefined
      ? variant
      : newVariant(variant, { wasmLocation: options.wasmLocation }),
  ).catch((error: unknown) => {
    modulePromise = undefined;
    throw error;
  });
  return modulePromise;
}

export interface SandboxLimits {
  /** Tiempo máximo de cada turno, en milisegundos (por defecto, 2000). */
  readonly turnMs?: number;
  /** Memoria máxima de la máquina virtual, en bytes (por defecto, 64 MB). */
  readonly memoryBytes?: number;
}

export type PluginStatus = 'running' | 'closed';

/** Error del plugin (una excepción sin atrapar o el presupuesto vencido). */
export class PluginRuntimeError extends Error {
  override readonly name = 'PluginRuntimeError';
}

const DEFAULT_TURN_MS = 2000;
const DEFAULT_MEMORY = 64 * 1024 * 1024;

/**
 * Un plugin en ejecución. Se crea con `PluginSandbox.start`, que corre el código principal
 * como primer turno; después, la interfaz y los eventos generan más turnos.
 */
export class PluginSandbox {
  readonly host: PluginApiHost;
  readonly bundle: PluginBundle;
  private readonly runtime: QuickJSRuntime;
  private readonly vm: QuickJSContext;
  private readonly turnMs: number;
  private deadline = Number.POSITIVE_INFINITY;
  private closed = false;
  private readonly unsubscribers: (() => void)[] = [];
  private readonly onClose: ((message: string | undefined) => void) | undefined;

  private constructor(
    module: QuickJSWASMModule,
    session: Session,
    bundle: PluginBundle,
    env: PluginEnvironment,
    limits: SandboxLimits,
  ) {
    this.bundle = bundle;
    this.turnMs = limits.turnMs ?? DEFAULT_TURN_MS;
    this.onClose = env.close?.bind(env);
    this.host = new PluginApiHost(session, bundle.manifest, {
      ...env,
      close: (message) => this.close(message),
    });
    this.runtime = module.newRuntime();
    this.runtime.setMemoryLimit(limits.memoryBytes ?? DEFAULT_MEMORY);
    this.runtime.setMaxStackSize(1024 * 1024);
    this.runtime.setInterruptHandler(() => Date.now() > this.deadline);
    this.vm = this.runtime.newContext();
    this.installBridge();
    this.unsubscribers.push(
      session.onSelectionChange(() => this.emit('selectionchange')),
      // La página también llega por el aviso de selección; se filtra en el preludio.
    );
  }

  /**
   * Carga QuickJS (si hace falta), crea la máquina y corre el código principal. Si el código
   * principal falla, el plugin se cierra y el error sale de acá.
   */
  static async start(
    session: Session,
    bundle: PluginBundle,
    env: PluginEnvironment = {},
    options: SandboxLimits & { wasmLocation?: string } = {},
  ): Promise<PluginSandbox> {
    const module = await loadQuickJs(
      options.wasmLocation === undefined ? {} : { wasmLocation: options.wasmLocation },
    );
    const sandbox = new PluginSandbox(module, session, bundle, env, options);
    try {
      sandbox.runTurn(() => sandbox.evaluate(bundle.code, `${bundle.manifest.id}/main.js`));
    } catch (error) {
      sandbox.dispose();
      throw error;
    }
    return sandbox;
  }

  get status(): PluginStatus {
    return this.closed ? 'closed' : 'running';
  }

  /** Mensaje de la interfaz del plugin (`parent.postMessage({ pluginMessage })`). */
  receiveUiMessage(message: unknown): void {
    if (this.closed) return;
    this.dispatch('message', message);
  }

  /** Cierra el plugin: avisa con el evento `close` y libera la máquina. */
  close(message?: string): void {
    if (this.closed) return;
    this.closed = true;
    try {
      if (!this.host.inTurn) this.dispatchNow('close', null);
    } catch {
      // Un error al cerrar no impide cerrar.
    }
    this.onClose?.(message);
    if (!this.host.inTurn) this.dispose();
    else void Promise.resolve().then(() => this.dispose());
  }

  // ── Interno ────────────────────────────────────────────────────────────────────

  private disposed = false;

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.closed = true;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.vm.dispose();
    this.runtime.dispose();
  }

  private lastPage: string | undefined;

  private emit(event: 'selectionchange'): void {
    if (this.closed || this.host.inTurn) return;
    const page = this.host.session.currentPage;
    const pageChanged = this.lastPage !== undefined && page !== this.lastPage;
    this.lastPage = page;
    try {
      if (pageChanged) this.dispatch('pagechange', { page });
      this.dispatch(event, null);
    } catch {
      // El error ya se informó por `log`.
    }
  }

  private dispatch(kind: string, data: unknown): void {
    if (this.closed) return;
    try {
      this.runTurn(() => this.dispatchNow(kind, data));
    } catch (error) {
      this.host.call('console', ['error', [errorText(error)]]);
      this.host.call('notify', [errorText(error), { error: true }]);
    }
  }

  private dispatchNow(kind: string, data: unknown): void {
    const fn = this.vm.getProp(this.vm.global, '__oblicua_dispatch');
    const kindHandle = this.vm.newString(kind);
    const dataHandle = this.vm.newString(JSON.stringify(data ?? null));
    try {
      this.unwrap(this.vm.callFunction(fn, this.vm.undefined, kindHandle, dataHandle));
    } finally {
      fn.dispose();
      kindHandle.dispose();
      dataHandle.dispose();
    }
  }

  /** Un turno: un paso del historial con presupuesto de tiempo; corre también las promesas. */
  private runTurn(body: () => void): void {
    if (this.lastPage === undefined) this.lastPage = this.host.session.currentPage;
    this.host.turn(() => {
      this.deadline = Date.now() + this.turnMs;
      try {
        body();
        this.drainJobs();
      } finally {
        this.deadline = Number.POSITIVE_INFINITY;
      }
    });
    this.lastPage = this.host.session.currentPage;
  }

  private drainJobs(): void {
    while (this.runtime.hasPendingJob()) {
      const result = this.runtime.executePendingJobs();
      if (result.error) {
        const message = this.errorMessage(result.error);
        result.error.dispose();
        throw new PluginRuntimeError(message);
      }
    }
  }

  private evaluate(code: string, filename: string): void {
    this.unwrap(this.vm.evalCode(code, filename, { type: 'global', strict: true }));
  }

  private unwrap(
    result: { value: QuickJSHandle; error?: undefined } | { error: QuickJSHandle },
  ): void {
    if (result.error !== undefined) {
      const message = this.errorMessage(result.error);
      result.error.dispose();
      throw new PluginRuntimeError(message);
    }
    result.value.dispose();
  }

  private errorMessage(handle: QuickJSHandle): string {
    const dumped = this.vm.dump(handle) as unknown;
    if (dumped && typeof dumped === 'object') {
      const { name, message } = dumped as { name?: unknown; message?: unknown };
      if (name === 'InternalError' && message === 'interrupted') {
        return `El plugin tardó más de ${this.turnMs} ms y se detuvo`;
      }
      if (typeof message === 'string') return message;
    }
    return String(dumped);
  }

  private installBridge(): void {
    const { vm } = this;
    const bridge = vm.newFunction('__oblicua_host', (nameHandle, argsHandle) => {
      const name = vm.getString(nameHandle);
      let reply: unknown;
      try {
        const args = JSON.parse(vm.getString(argsHandle)) as unknown[];
        const value = this.host.call(name, args);
        reply = { ok: value === undefined ? null : value };
      } catch (error) {
        reply = { error: errorText(error) };
      }
      return vm.newString(JSON.stringify(reply));
    });
    vm.setProp(vm.global, '__oblicua_host', bridge);
    bridge.dispose();
    const id = vm.newString(this.bundle.manifest.id);
    vm.setProp(vm.global, '__oblicua_plugin_id', id);
    id.dispose();
    this.deadline = Date.now() + this.turnMs;
    this.unwrap(
      vm.evalCode(PRELUDE, 'oblicua-canvas:prelude.js', { type: 'global', strict: true }),
    );
    this.deadline = Number.POSITIVE_INFINITY;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
