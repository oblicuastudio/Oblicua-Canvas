import { useSyncExternalStore } from 'react';
import { useRenderEngine } from '../canvas/engine';
import type { FontService } from './service';

const noop = () => () => {};

/** El servicio de fuentes (cuando terminó de cargar el render), al día con sus cambios. */
export function useFonts(): FontService | undefined {
  const engine = useRenderEngine();
  const fonts = engine.status === 'ready' ? engine.engine.fonts : undefined;
  useSyncExternalStore(
    fonts ? (notify) => fonts.subscribe(notify) : noop,
    () => fonts?.version ?? -1,
  );
  return fonts;
}
