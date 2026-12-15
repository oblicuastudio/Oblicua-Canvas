/**
 * Línea base de fps del lienzo con 10.000 nodos (docs/arquitectura.md §5, ADR 0020).
 *
 * Recorre tres escenarios (ver `Scenario`) moviendo la cámara en cada cuadro con eventos de rueda reales
 * (el mismo camino que el usuario) y mide:
 * - el intervalo entre cuadros (`requestAnimationFrame`): lo que se siente como fps;
 * - el tiempo de CPU de cada cuadro dibujado, que informa el propio renderer.
 *
 * `pnpm bench:fps` imprime los resultados; con `OBLICUA_FPS_BASE=1` además los guarda en
 * `tools/bench/fps-base.json`, que es la línea base versionada.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { makeSyntheticFile } from '@oblicua-canvas/core/testing/synthetic';
import { serializeOblicuaJson } from '@oblicua-canvas/format';
import { expect, type Page, test } from '@playwright/test';

declare global {
  interface Window {
    __oblicua?: {
      frames: { drawMs: number; visible: number }[];
      backend?: string;
      wasmBytes?: () => number;
    };
  }
}

const NODES = 10_000;
const FRAMES = 240;
const BASE_FILE = join(import.meta.dirname, '../../../tools/bench/fps-base.json');

interface Summary {
  frames: number;
  fps: number;
  intervalMs: { p50: number; p95: number; max: number };
  drawMs: { p50: number; p95: number; max: number };
  visible: number;
}

/**
 * - `pan-general`: desplazar con el documento entero ajustado a la vista (miles de nodos).
 * - `zoom-general`: acercar y alejar entre el ajuste total y unas tres veces más cerca.
 * - `pan-100`: desplazar al 100 % (unos cientos de nodos).
 */
type Scenario = 'pan-general' | 'zoom-general' | 'pan-100';

/** Corre un escenario dentro de la página y devuelve sus mediciones. */
async function run(page: Page, scenario: Scenario): Promise<Summary> {
  return page.evaluate(
    async ({ scenario, frames }) => {
      const probe = window.__oblicua;
      if (!probe) throw new Error('Falta la sonda de medición (¿falta ?escena=sintetica?)');
      const canvas = document.querySelector('main') as HTMLElement;
      const box = canvas.getBoundingClientRect();
      const center = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
      const wheel = (init: WheelEventInit) =>
        canvas.dispatchEvent(
          new WheelEvent('wheel', { ...center, bubbles: true, cancelable: true, ...init }),
        );
      const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

      // Punto de partida de cada escenario.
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
      const stamps: number[] = [];
      for (let i = 0; i < frames; i++) {
        stamps.push(await nextFrame());
        const phase = Math.floor(i / 60) % 2 === 0 ? 1 : -1;
        // Acerca y aleja entre el ajuste total y unas tres veces más cerca: casi todo sigue visible.
        if (scenario === 'zoom-general') wheel({ deltaY: -2 * phase, ctrlKey: true });
        else wheel({ deltaX: 9 * phase, deltaY: 5 * phase });
      }
      await nextFrame();

      const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
      const pick = (values: number[], q: number) =>
        values.length === 0
          ? 0
          : (values[Math.min(values.length - 1, Math.floor(values.length * q))] as number);
      const stats = (values: number[]) => {
        const s = sorted(values);
        return { p50: pick(s, 0.5), p95: pick(s, 0.95), max: s.at(-1) ?? 0 };
      };
      const intervals = stamps.slice(1).map((t, i) => t - (stamps[i] as number));
      const mean = intervals.reduce((sum, value) => sum + value, 0) / Math.max(1, intervals.length);
      const draws = probe.frames.map((f) => f.drawMs);
      return {
        frames: probe.frames.length,
        fps: 1000 / mean,
        intervalMs: stats(intervals),
        drawMs: stats(draws),
        visible: stats(probe.frames.map((f) => f.visible)).p50,
      };
    },
    { scenario, frames: FRAMES },
  );
}

/** GPU que usa el navegador (si lo informa). */
async function gpu(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'sin WebGL2';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(
      info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
  });
}

const round = (value: number) => Math.round(value * 10) / 10;
const roundAll = (summary: Summary): Summary => ({
  frames: summary.frames,
  fps: round(summary.fps),
  intervalMs: {
    p50: round(summary.intervalMs.p50),
    p95: round(summary.intervalMs.p95),
    max: round(summary.intervalMs.max),
  },
  drawMs: {
    p50: round(summary.drawMs.p50),
    p95: round(summary.drawMs.p95),
    max: round(summary.drawMs.max),
  },
  visible: summary.visible,
});

test(`fps con ${NODES} nodos`, async ({ page, browser }) => {
  await page.goto(`/?escena=sintetica&nodos=${NODES}`);
  await expect(page.getByRole('main', { name: 'Lienzo' })).toHaveAttribute('data-ready', '');
  await page.waitForFunction(() => (window.__oblicua?.frames.length ?? 0) > 0);

  const results: Record<Scenario, Summary> = {
    'pan-general': roundAll(await run(page, 'pan-general')),
    'zoom-general': roundAll(await run(page, 'zoom-general')),
    'pan-100': roundAll(await run(page, 'pan-100')),
  };
  // Memoria con la escena de 10.000 nodos: el heap de JS (Chrome) más el de WASM de CanvasKit.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const jsHeap = metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value ?? 0;
  const wasmHeap = await page.evaluate(() => window.__oblicua?.wasmBytes?.() ?? 0);
  const memory = {
    jsHeapMiB: round(jsHeap / 2 ** 20),
    canvasKitWasmMiB: round(wasmHeap / 2 ** 20),
    totalMiB: round((jsHeap + wasmHeap) / 2 ** 20),
  };
  const report = {
    $comment:
      'Línea base de fps del lienzo (pnpm bench:fps con OBLICUA_FPS_BASE=1). Escenarios: desplazar y hacer zoom con el documento entero a la vista, y desplazar al 100 %. intervalMs es el tiempo entre cuadros; drawMs, el tiempo de CPU del renderer; visible, la mediana de nodos dibujados. memory es el heap de JS más el de WASM de CanvasKit; open, abrir un .ocanvas.json de 10.000 nodos (importMs) y volver a abrirlo del dispositivo (reopenMs). Ver docs/adr/0020-render-del-lienzo.md y 0027.',
    date: new Date().toISOString().slice(0, 10),
    nodes: NODES,
    framesPerScenario: FRAMES,
    machine: {
      os: `${platform()} ${release()}`,
      cpu: cpus()[0]?.model.trim() ?? 'desconocida',
      memoryGiB: Math.round(totalmem() / 2 ** 30),
      gpu: await gpu(page),
      browser: `Chromium ${browser.version()}`,
      headed: process.env.OBLICUA_FPS_HEADED === '1',
      backend: await page.evaluate(() => window.__oblicua?.backend),
    },
    results,
    memory,
    open: await openTime(browser),
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}
`);
  if (process.env.OBLICUA_FPS_BASE === '1')
    writeFileSync(BASE_FILE, `${JSON.stringify(report, null, 2)}\n`);

  for (const summary of Object.values(results)) expect(summary.frames).toBeGreaterThan(FRAMES / 2);
});

/**
 * Abrir un archivo de 10.000 nodos (`.ocanvas.json`) con Abrir…: desde que se elige el archivo
 * hasta que el lienzo está listo y las capas aparecen. Usa el `<input type="file">` (sin File
 * System Access) para poder elegir el archivo desde la prueba.
 */
async function openTime(
  browser: import('@playwright/test').Browser,
): Promise<{ nodes: number; importMs: number; reopenMs: number }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
  });
  const file = join(mkdtempSync(join(tmpdir(), 'oblicua-canvas-')), 'diez-mil.ocanvas.json');
  writeFileSync(file, serializeOblicuaJson(makeSyntheticFile(NODES)));
  // Desde que existe el Inicio, el editor se abre con ?editor.
  await page.goto('/?editor');
  await expect(page.getByRole('main', { name: 'Lienzo' })).toHaveAttribute('data-ready', '');
  const choosing = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  const chooser = await choosing;
  const start = Date.now();
  await chooser.setFiles(file);
  await expect(page.getByRole('row', { name: 'Marco 100', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('main', { name: 'Lienzo' })).toHaveAttribute('data-ready', '');
  const ms = Date.now() - start;
  // Volver a abrirlo desde el dispositivo (recargar la página): el caso de todos los días.
  const reloadStart = Date.now();
  await page.reload();
  await expect(page.getByRole('row', { name: 'Marco 100', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('main', { name: 'Lienzo' })).toHaveAttribute('data-ready', '');
  const reopenMs = Date.now() - reloadStart;
  await context.close();
  return { nodes: NODES, importMs: ms, reopenMs };
}
