import type { ExportSetting } from '@oblicua-canvas/format';

/**
 * Nombre del archivo exportado, como en Figma: el nombre de la capa, el sufijo y, si no hay
 * sufijo y la escala no es 1, "@2x". Sin caracteres que los sistemas de archivos no aceptan.
 */
export function exportFileName(
  layerName: string,
  setting: ExportSetting,
  fallback = 'Capa',
): string {
  const base = (layerName.trim() || fallback).replace(/[\\/:*?"<>|]+/g, '-');
  const suffix = setting.suffix || (setting.scale !== 1 ? `@${setting.scale}x` : '');
  return `${base}${suffix}.${setting.format}`;
}
