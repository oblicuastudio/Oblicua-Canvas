import { gridExample, renameExample } from '../examples';
import type { PluginBundle } from '../manifest';
import { cleanUp } from './clean';
import { contrastCheck, palette } from './color';
import { calendar, chart, table } from './data';
import { designReview, flowArrows, renameLayers, repeat, selectSimilar } from './layers';
import { qrCode } from './qr';
import { organicShapes } from './shapes';
import { deviceMockup, gradients, isometric, softShadows, typeScale } from './style';
import { fillerText, sampleData } from './text';

/** Los plugins que vienen con el editor, gratis y sin instalar nada (ADR 0087). */
export const BUILTIN_PLUGINS: readonly PluginBundle[] = [
  fillerText,
  sampleData,
  chart,
  table,
  qrCode,
  calendar,
  palette,
  gradients,
  softShadows,
  typeScale,
  organicShapes,
  isometric,
  deviceMockup,
  repeat,
  gridExample,
  flowArrows,
  contrastCheck,
  designReview,
  selectSimilar,
  renameLayers,
  renameExample,
  cleanUp,
];

export {
  calendar,
  chart,
  cleanUp,
  contrastCheck,
  designReview,
  deviceMockup,
  fillerText,
  flowArrows,
  gradients,
  isometric,
  organicShapes,
  palette,
  qrCode,
  renameLayers,
  repeat,
  sampleData,
  selectSimilar,
  softShadows,
  table,
  typeScale,
};
