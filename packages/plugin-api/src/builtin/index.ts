import { gridExample, renameExample } from '../examples';
import type { PluginBundle } from '../manifest';
import { cleanUp } from './clean';
import { contrastCheck, palette } from './color';
import { calendar, chart, table } from './data';
import {
  avatars,
  buttonSet,
  confetti,
  darkMode,
  patterns,
  redlines,
  replaceFonts,
  wireframes,
} from './extra';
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
  avatars,
  wireframes,
  buttonSet,
  palette,
  gradients,
  softShadows,
  typeScale,
  darkMode,
  replaceFonts,
  organicShapes,
  patterns,
  confetti,
  isometric,
  deviceMockup,
  repeat,
  gridExample,
  flowArrows,
  redlines,
  contrastCheck,
  designReview,
  selectSimilar,
  renameLayers,
  renameExample,
  cleanUp,
];

export {
  avatars,
  buttonSet,
  calendar,
  chart,
  cleanUp,
  confetti,
  contrastCheck,
  darkMode,
  designReview,
  deviceMockup,
  fillerText,
  flowArrows,
  gradients,
  isometric,
  organicShapes,
  palette,
  patterns,
  qrCode,
  redlines,
  renameLayers,
  repeat,
  replaceFonts,
  sampleData,
  selectSimilar,
  softShadows,
  table,
  typeScale,
  wireframes,
};
