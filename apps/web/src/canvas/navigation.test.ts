import { describe, expect, it } from 'vitest';
import {
  ARROW_STEP,
  ARROW_STEP_LARGE,
  arrowPan,
  startsPan,
  wheelAction,
  zoomActionForKey,
} from './navigation';

const wheel = (overrides: Partial<Parameters<typeof wheelAction>[0]> = {}) => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...overrides,
});

const key = (overrides: Partial<Parameters<typeof zoomActionForKey>[0]> = {}) => ({
  key: '',
  code: '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
});

describe('rueda y trackpad', () => {
  it('sin modificadores desplaza: el contenido va al revés que la rueda', () => {
    expect(wheelAction(wheel({ deltaX: 10, deltaY: 30 }))).toEqual({
      type: 'pan',
      dx: -10,
      dy: -30,
    });
  });

  it('convierte líneas y páginas a píxeles', () => {
    expect(wheelAction(wheel({ deltaY: 3, deltaMode: 1 }))).toEqual({
      type: 'pan',
      dx: -0,
      dy: -48,
    });
    expect(wheelAction(wheel({ deltaY: 1, deltaMode: 2 }))).toEqual({
      type: 'pan',
      dx: -0,
      dy: -800,
    });
  });

  it('con Mayús, la rueda vertical desplaza en horizontal', () => {
    expect(wheelAction(wheel({ deltaY: 40, shiftKey: true }))).toEqual({
      type: 'pan',
      dx: -40,
      dy: 0,
    });
    // En macOS el sistema ya convierte a deltaX: se respeta.
    expect(wheelAction(wheel({ deltaX: 40, shiftKey: true }))).toEqual({
      type: 'pan',
      dx: -40,
      dy: -0,
    });
  });

  it('con Ctrl o ⌘ (y al pellizcar) hace zoom, acotado por evento', () => {
    const zoomIn = wheelAction(wheel({ deltaY: -2, ctrlKey: true }));
    expect(zoomIn.type).toBe('zoom');
    expect(zoomIn.type === 'zoom' && zoomIn.factor).toBeCloseTo(Math.exp(0.02));
    const notch = wheelAction(wheel({ deltaY: 100, metaKey: true }));
    expect(notch.type === 'zoom' && notch.factor).toBeCloseTo(Math.exp(-0.5));
  });
});

describe('atajos de zoom', () => {
  it('Ctrl/⌘ + y − acercan y alejan, también en el teclado numérico', () => {
    expect(zoomActionForKey(key({ key: '+', ctrlKey: true }))).toBe('in');
    expect(zoomActionForKey(key({ key: '=', metaKey: true }))).toBe('in');
    expect(zoomActionForKey(key({ key: '-', ctrlKey: true }))).toBe('out');
    expect(zoomActionForKey(key({ key: '+', code: 'NumpadAdd', ctrlKey: true }))).toBe('in');
    expect(zoomActionForKey(key({ key: '-', code: 'NumpadSubtract', ctrlKey: true }))).toBe('out');
    expect(zoomActionForKey(key({ key: 'z', ctrlKey: true }))).toBeUndefined();
  });

  it('Mayús+0, 1 y 2 se leen por tecla física, sin importar la distribución', () => {
    // En una distribución española, Mayús+0 produce "=" y Mayús+1, "!".
    expect(zoomActionForKey(key({ key: '=', code: 'Digit0', shiftKey: true }))).toBe('reset');
    expect(zoomActionForKey(key({ key: '!', code: 'Digit1', shiftKey: true }))).toBe('fit-all');
    expect(zoomActionForKey(key({ key: '"', code: 'Digit2', shiftKey: true }))).toBe(
      'fit-selection',
    );
    expect(zoomActionForKey(key({ key: '1', code: 'Digit1' }))).toBeUndefined();
    expect(zoomActionForKey(key({ key: '3', code: 'Digit3', shiftKey: true }))).toBeUndefined();
    expect(
      zoomActionForKey(key({ key: '1', code: 'Digit1', shiftKey: true, altKey: true })),
    ).toBeUndefined();
  });
});

describe('flechas y arrastre', () => {
  it('las flechas desplazan; con Mayús, un paso largo', () => {
    expect(
      arrowPan({
        key: 'ArrowLeft',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      }),
    ).toEqual({ dx: ARROW_STEP, dy: 0 });
    expect(
      arrowPan({ key: 'ArrowDown', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false }),
    ).toEqual({ dx: 0, dy: -ARROW_STEP_LARGE });
    expect(
      arrowPan({
        key: 'ArrowRight',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      }),
    ).toEqual({ dx: -ARROW_STEP, dy: 0 });
    expect(
      arrowPan({ key: 'ArrowUp', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }),
    ).toEqual({ dx: 0, dy: ARROW_STEP });
    expect(
      arrowPan({ key: 'ArrowUp', shiftKey: false, ctrlKey: true, metaKey: false, altKey: false }),
    ).toBeUndefined();
    expect(
      arrowPan({ key: 'a', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }),
    ).toBeUndefined();
  });

  it('se desplaza con el botón del medio, o con el principal y la Mano o el espacio', () => {
    expect(startsPan(1, false, false)).toBe(true);
    expect(startsPan(0, true, false)).toBe(true);
    expect(startsPan(0, false, true)).toBe(true);
    expect(startsPan(0, false, false)).toBe(false);
    expect(startsPan(2, true, true)).toBe(false);
  });
});
