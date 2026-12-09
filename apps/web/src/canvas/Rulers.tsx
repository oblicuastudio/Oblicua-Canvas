import { useLingui } from '@lingui/react/macro';
import type { Rect } from '@oblicua-canvas/core';
import type { Camera } from '@oblicua-canvas/renderer/camera';
import { useEffect, useRef } from 'react';
import { RULER_SIZE } from './controller';
import { useViewStore } from './view-store';

/** Pasos posibles entre números de la regla, en unidades de la página. */
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000];
/** Separación mínima entre números, en píxeles de pantalla. */
const MIN_SPACING = 64;

/** Paso entre números para el zoom actual: el más chico que deja lugar para el texto. */
export function rulerStep(zoom: number): number {
  return STEPS.find((step) => step * zoom >= MIN_SPACING) ?? (STEPS.at(-1) as number);
}

/** Valores donde va un número dentro de `[from, to]` (unidades de la página). */
export function rulerTicks(from: number, to: number, step: number): number[] {
  const ticks: number[] = [];
  for (let value = Math.ceil(from / step) * step; value <= to; value += step) ticks.push(value);
  return ticks;
}

interface RulersProps {
  /** Caja de la selección en la página: se marca en las reglas. */
  selection: Rect | undefined;
  onGuideStart: (axis: 'x' | 'y', event: PointerEvent) => void;
  onGuideMove: (event: PointerEvent) => void;
  onGuideEnd: (event: PointerEvent) => void;
}

/**
 * Reglas arriba y a la izquierda del lienzo (Mayús+R). Son interfaz, no documento: se
 * dibujan con un lienzo 2D y la tipografía de la interfaz. Arrastrar desde una regla crea
 * una guía (la de arriba, horizontal; la de la izquierda, vertical).
 */
export function Rulers(props: RulersProps) {
  const { t } = useLingui();
  return (
    <>
      <Ruler orientation="horizontal" label={t`Regla horizontal`} {...props} />
      <Ruler orientation="vertical" label={t`Regla vertical`} {...props} />
      <div className="ruler__corner" aria-hidden="true" />
    </>
  );
}

function Ruler({
  orientation,
  label,
  selection,
  onGuideStart,
  onGuideMove,
  onGuideEnd,
}: RulersProps & { orientation: 'horizontal' | 'vertical'; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const camera = useViewStore((state) => state.camera);
  const viewport = useViewStore((state) => state.viewport);
  const dragging = useRef(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    draw(canvas, orientation, camera, viewport, selection);
  }, [orientation, camera, viewport, selection]);

  return (
    <canvas
      ref={ref}
      className={`ruler ruler--${orientation}`}
      role="img"
      aria-label={label}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // La regla está dentro del lienzo: el evento no tiene que llegar a las herramientas.
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = true;
        onGuideStart(orientation === 'horizontal' ? 'y' : 'x', event.nativeEvent);
      }}
      onPointerMove={(event) => {
        event.stopPropagation();
        if (dragging.current) onGuideMove(event.nativeEvent);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (!dragging.current) return;
        dragging.current = false;
        onGuideEnd(event.nativeEvent);
      }}
    />
  );
}

function draw(
  canvas: HTMLCanvasElement,
  orientation: 'horizontal' | 'vertical',
  camera: Camera,
  viewport: { width: number; height: number },
  selection: Rect | undefined,
): void {
  const ratio = window.devicePixelRatio || 1;
  const length = orientation === 'horizontal' ? viewport.width : viewport.height;
  const width = orientation === 'horizontal' ? length : RULER_SIZE;
  const height = orientation === 'horizontal' ? RULER_SIZE : length;
  if (length <= 0) return;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  if (!context) return;
  const style = getComputedStyle(canvas);
  const color = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;

  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.fillStyle = color('--ob-surface-1', '#15111b');
  context.fillRect(0, 0, width, height);

  // A lo largo de la regla, la coordenada de pantalla de un valor de la página.
  const origin = orientation === 'horizontal' ? camera.x : camera.y;
  const toScreen = (value: number) => (value - origin) * camera.zoom;

  if (selection) {
    const from = orientation === 'horizontal' ? selection.x : selection.y;
    const size = orientation === 'horizontal' ? selection.width : selection.height;
    context.fillStyle = color('--ob-accent-soft', 'rgb(139 44 245 / 0.22)');
    if (orientation === 'horizontal')
      context.fillRect(toScreen(from), 0, size * camera.zoom, height);
    else context.fillRect(0, toScreen(from), width, size * camera.zoom);
  }

  const step = rulerStep(camera.zoom);
  const ticks = rulerTicks(origin, origin + length / camera.zoom, step / 5);
  context.strokeStyle = color('--ob-border', '#3a3146');
  context.fillStyle = color('--ob-text-3', '#968ba3');
  context.font = `10px ${color('--ob-font-ui', 'system-ui')}`;
  context.lineWidth = 1;
  context.beginPath();
  for (const value of ticks) {
    const at = Math.round(toScreen(value)) + 0.5;
    const major = Math.abs(value / step - Math.round(value / step)) < 1e-6;
    const tick = major ? RULER_SIZE * 0.5 : RULER_SIZE * 0.2;
    if (orientation === 'horizontal') {
      context.moveTo(at, RULER_SIZE);
      context.lineTo(at, RULER_SIZE - tick);
    } else {
      context.moveTo(RULER_SIZE, at);
      context.lineTo(RULER_SIZE - tick, at);
    }
    if (!major) continue;
    const text = String(Math.round(value));
    if (orientation === 'horizontal') {
      context.fillText(text, at + 3, 10);
    } else {
      context.save();
      context.translate(10, at - 3);
      context.rotate(-Math.PI / 2);
      context.fillText(text, 0, 0);
      context.restore();
    }
  }
  // Borde contra el lienzo.
  if (orientation === 'horizontal') {
    context.moveTo(0, RULER_SIZE - 0.5);
    context.lineTo(width, RULER_SIZE - 0.5);
  } else {
    context.moveTo(RULER_SIZE - 0.5, 0);
    context.lineTo(RULER_SIZE - 0.5, height);
  }
  context.stroke();
}
