/**
 * Navegación del lienzo: cómo se traducen la rueda, el teclado y el puntero a movimientos
 * de la cámara. Son funciones puras; las usa `CanvasController`.
 *
 * Convención (como Figma, ADR 0020): la rueda y el trackpad desplazan; con Ctrl o ⌘, y al
 * pellizcar el trackpad, hacen zoom; con Mayús, la rueda desplaza en horizontal.
 */

export type WheelAction =
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'zoom'; factor: number };

type WheelInfo = Pick<
  WheelEvent,
  'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'metaKey' | 'shiftKey'
>;

/** Píxeles por línea y por página cuando la rueda no informa en píxeles. */
const LINE_PIXELS = 16;
const PAGE_PIXELS = 800;
/** Un paso de la rueda del mouse (±100 px) aleja o acerca un 40 %; el pellizco es proporcional. */
const ZOOM_SPEED = 0.01;
const MAX_ZOOM_DELTA = 50;

export function wheelAction(event: WheelInfo): WheelAction {
  const unit = event.deltaMode === 1 ? LINE_PIXELS : event.deltaMode === 2 ? PAGE_PIXELS : 1;
  const deltaX = event.deltaX * unit;
  const deltaY = event.deltaY * unit;
  if (event.ctrlKey || event.metaKey) {
    const delta = Math.max(-MAX_ZOOM_DELTA, Math.min(MAX_ZOOM_DELTA, deltaY));
    return { type: 'zoom', factor: Math.exp(-delta * ZOOM_SPEED) };
  }
  if (event.shiftKey && deltaX === 0) return { type: 'pan', dx: -deltaY, dy: 0 };
  return { type: 'pan', dx: -deltaX, dy: -deltaY };
}

export type ZoomAction = 'in' | 'out' | 'reset' | 'fit-all' | 'fit-selection';

type KeyInfo = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/**
 * Atajos de zoom: Ctrl/⌘ + y Ctrl/⌘ − acercan y alejan; Mayús+0 va al 100 %, Mayús+1 muestra
 * todo y Mayús+2 la selección. Los números se leen por tecla física (`code`), porque con
 * Mayús cada distribución de teclado produce un carácter distinto.
 */
export function zoomActionForKey(event: KeyInfo): ZoomAction | undefined {
  const command = event.ctrlKey || event.metaKey;
  if (event.altKey) return undefined;
  if (command) {
    if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') return 'in';
    if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') return 'out';
    return undefined;
  }
  if (!event.shiftKey) return undefined;
  switch (event.code) {
    case 'Digit0':
    case 'Numpad0':
      return 'reset';
    case 'Digit1':
    case 'Numpad1':
      return 'fit-all';
    case 'Digit2':
    case 'Numpad2':
      return 'fit-selection';
    default:
      return undefined;
  }
}

/** Paso de desplazamiento con las flechas, en píxeles de pantalla (con Mayús, uno largo). */
export const ARROW_STEP = 48;
export const ARROW_STEP_LARGE = 240;

/** Desplazamiento del contenido para una flecha; `undefined` si la tecla no es una flecha. */
export function arrowPan(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>,
): { dx: number; dy: number } | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
  const step = event.shiftKey ? ARROW_STEP_LARGE : ARROW_STEP;
  switch (event.key) {
    case 'ArrowLeft':
      return { dx: step, dy: 0 };
    case 'ArrowRight':
      return { dx: -step, dy: 0 };
    case 'ArrowUp':
      return { dx: 0, dy: step };
    case 'ArrowDown':
      return { dx: 0, dy: -step };
    default:
      return undefined;
  }
}

/** Se arrastra para desplazar con el botón del medio, o con el principal si está la Mano o el espacio. */
export function startsPan(button: number, handTool: boolean, spaceHeld: boolean): boolean {
  return button === 1 || (button === 0 && (handTool || spaceHeld));
}

/** Por debajo de esta distancia (px) un arrastre todavía cuenta como clic. */
export const CLICK_SLOP = 3;
