import { applyToPoint } from '@oblicua-canvas/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Camera,
  clampZoom,
  DEFAULT_CAMERA,
  fitRect,
  MAX_ZOOM,
  MIN_ZOOM,
  pageToScreen,
  panBy,
  screenToPage,
  viewMatrix,
  visibleRect,
  zoomAt,
  zoomBy,
  zoomStep,
} from './camera';

const coord = fc.double({ min: -1e4, max: 1e4, noNaN: true });
const camera = fc.record({
  x: coord,
  y: coord,
  zoom: fc.double({ min: MIN_ZOOM, max: MAX_ZOOM, noNaN: true }),
});
const point = fc.record({ x: coord, y: coord });

describe('cámara', () => {
  it('pantalla y página son inversas', () => {
    fc.assert(
      fc.property(camera, point, (c, p) => {
        const back = screenToPage(c, pageToScreen(c, p));
        expect(back.x).toBeCloseTo(p.x, 6);
        expect(back.y).toBeCloseTo(p.y, 6);
      }),
    );
  });

  it('la matriz de vista coincide con pageToScreen escalado por la densidad', () => {
    fc.assert(
      fc.property(camera, point, fc.constantFrom(1, 1.5, 2, 3), (c, p, ratio) => {
        const viaMatrix = applyToPoint(viewMatrix(c, ratio), p);
        const viaScreen = pageToScreen(c, p);
        expect(viaMatrix.x).toBeCloseTo(viaScreen.x * ratio, 4);
        expect(viaMatrix.y).toBeCloseTo(viaScreen.y * ratio, 4);
      }),
    );
  });

  it('el zoom deja fijo el punto bajo el puntero y respeta los límites', () => {
    fc.assert(
      fc.property(camera, point, fc.double({ min: 0.001, max: 1000, noNaN: true }), (c, p, f) => {
        const next = zoomBy(c, p, f);
        expect(next.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
        expect(next.zoom).toBeLessThanOrEqual(MAX_ZOOM);
        const before = screenToPage(c, p);
        const after = screenToPage(next, p);
        expect(after.x).toBeCloseTo(before.x, 4);
        expect(after.y).toBeCloseTo(before.y, 4);
      }),
    );
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(zoomAt(DEFAULT_CAMERA, { x: 0, y: 0 }, 1e9).zoom).toBe(MAX_ZOOM);
  });

  it('desplazar mueve el contenido en pantalla', () => {
    const c: Camera = { x: 100, y: 50, zoom: 2 };
    const moved = panBy(c, 20, -10);
    expect(pageToScreen(moved, { x: 100, y: 50 })).toEqual({ x: 20, y: -10 });
  });

  it('la parte visible depende del zoom', () => {
    expect(visibleRect({ x: 10, y: 20, zoom: 2 }, { width: 800, height: 600 })).toEqual({
      x: 10,
      y: 20,
      width: 400,
      height: 300,
    });
  });

  it('ajustar centra el rectángulo, deja margen y no agranda más allá del máximo', () => {
    const viewport = { width: 1000, height: 600 };
    const big = fitRect({ x: 0, y: 0, width: 4000, height: 1000 }, viewport);
    expect(big.zoom).toBeCloseTo((1000 - 96) / 4000);
    const center = pageToScreen(big, { x: 2000, y: 500 });
    expect(center.x).toBeCloseTo(500);
    expect(center.y).toBeCloseTo(300);

    expect(fitRect({ x: 0, y: 0, width: 10, height: 10 }, viewport).zoom).toBe(1);
    expect(fitRect({ x: 0, y: 0, width: 10, height: 10 }, viewport, { maxZoom: 8 }).zoom).toBe(8);
    // Una línea horizontal o un punto también se pueden ajustar.
    expect(fitRect({ x: 0, y: 0, width: 2000, height: 0 }, viewport).zoom).toBeCloseTo(904 / 2000);
    expect(fitRect({ x: 5, y: 5, width: 0, height: 0 }, viewport, { padding: 0 })).toEqual({
      x: -495,
      y: -295,
      zoom: 1,
    });
  });

  it('si los paneles tapan casi todo, encuadra en el lienzo entero', () => {
    const rect = { x: 0, y: 0, width: 1440, height: 1024 };
    const narrow = { width: 700, height: 600 };
    const insets = { left: 300, right: 300, top: 60, bottom: 60 };
    expect(fitRect(rect, narrow, { insets }).zoom).toBeGreaterThan(0.35);
    // Con lugar de sobra, sí los esquiva.
    const wide = fitRect(rect, { width: 1440, height: 900 }, { insets });
    expect(pageToScreen(wide, { x: 0, y: 0 }).x).toBeGreaterThanOrEqual(300);
  });

  it('los pasos de zoom son potencias de dos', () => {
    expect(zoomStep(1, 1)).toBe(2);
    expect(zoomStep(1, -1)).toBe(0.5);
    expect(zoomStep(0.7, 1)).toBe(1);
    expect(zoomStep(0.7, -1)).toBe(0.5);
    expect(zoomStep(3, -1)).toBe(2);
    expect(zoomStep(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
    expect(zoomStep(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  });
});
