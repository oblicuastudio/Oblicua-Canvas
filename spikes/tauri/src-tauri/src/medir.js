// Medición dentro de Tauri: espera el lienzo listo y corre pan y zoom con eventos de rueda,
// como apps/web/perf/fps.spec.ts. Avisa el resultado con invoke('reportar').
(() => {
  const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const FRAMES = 240;

  async function run(scenario) {
    const probe = window.__oblicua;
    const canvas = document.querySelector('main');
    const box = canvas.getBoundingClientRect();
    const center = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
    const wheel = (init) =>
      canvas.dispatchEvent(
        new WheelEvent('wheel', { ...center, bubbles: true, cancelable: true, ...init }),
      );
    window.dispatchEvent(
      new KeyboardEvent(
        'keydown',
        scenario === 'pan-100'
          ? { key: '=', code: 'Digit0', shiftKey: true }
          : { key: '!', code: 'Digit1', shiftKey: true },
      ),
    );
    for (let i = 0; i < 10; i++) await nextFrame();
    probe.frames.length = 0;
    const stamps = [];
    for (let i = 0; i < FRAMES; i++) {
      stamps.push(await nextFrame());
      const phase = Math.floor(i / 60) % 2 === 0 ? 1 : -1;
      if (scenario === 'zoom-general') wheel({ deltaY: -2 * phase, ctrlKey: true });
      else wheel({ deltaX: 9 * phase, deltaY: 5 * phase });
    }
    await nextFrame();
    const sorted = (values) => [...values].sort((a, b) => a - b);
    const pick = (values, q) =>
      values[Math.min(values.length - 1, Math.floor(values.length * q))] ?? 0;
    const intervals = stamps.slice(1).map((t, i) => t - stamps[i]);
    const mean = intervals.reduce((s, v) => s + v, 0) / Math.max(1, intervals.length);
    const draws = sorted(probe.frames.map((f) => f.drawMs));
    const round = (v) => Math.round(v * 10) / 10;
    return {
      fps: round(1000 / mean),
      intervalP95: round(pick(sorted(intervals), 0.95)),
      drawP50: round(pick(draws, 0.5)),
      drawP95: round(pick(draws, 0.95)),
    };
  }

  async function start() {
    const main = document.querySelector('main');
    if (!main || !main.hasAttribute('data-ready') || !window.__oblicua?.frames.length) {
      setTimeout(start, 50);
      return;
    }
    const readyMs = await invoke('listo');
    // Esperar a que la página quieta quede grabada (caché de Picture).
    await new Promise((resolve) => setTimeout(resolve, 600));
    const results = {};
    for (const scenario of ['pan-general', 'zoom-general', 'pan-100'])
      results[scenario] = await run(scenario);
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    await invoke('reportar', {
      json: JSON.stringify({
        readyMs,
        backend: window.__oblicua.backend,
        gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'desconocida',
        userAgent: navigator.userAgent,
        wasmMiB: Math.round((window.__oblicua.wasmBytes?.() ?? 0) / 2 ** 20),
        results,
      }),
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
