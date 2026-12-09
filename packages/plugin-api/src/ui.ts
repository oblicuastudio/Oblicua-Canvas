/**
 * Interfaz de un plugin: un iframe `sandbox="allow-scripts"` (origen nulo) con `srcdoc`.
 *
 * El editor arma el documento con una CSP que solo deja conectarse a los dominios del
 * manifiesto. La interfaz habla con el código del plugin con `postMessage`, como en Figma:
 * `parent.postMessage({ pluginMessage: … }, '*')` para mandar, y `event.data.pluginMessage`
 * al recibir.
 */
import type { PluginManifest } from './manifest';

/** Atributo `sandbox` del iframe: scripts sí; mismo origen, formularios, ventanas y navegación arriba, no. */
export const PLUGIN_IFRAME_SANDBOX = 'allow-scripts';

/** CSP de la interfaz de un plugin. */
export function pluginUiCsp(manifest: PluginManifest): string {
  const network = manifest.network.join(' ');
  const remote = network === '' ? '' : ` ${network}`;
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    `img-src data: blob:${remote}`,
    `font-src data:${remote}`,
    `media-src data: blob:${remote}`,
    `connect-src${remote === '' ? " 'none'" : remote}`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

function escapeAttribute(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

/**
 * Documento para el `srcdoc` del iframe: la CSP va primero, antes de cualquier cosa del
 * plugin, para que ninguna etiqueta suya cargue algo antes de que rija.
 */
export function buildPluginUiDocument(manifest: PluginManifest, html: string): string {
  const meta =
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(pluginUiCsp(manifest))}">` +
    '<meta charset="utf-8"><meta name="color-scheme" content="dark light">';
  return `<!doctype html><html><head>${meta}</head><body>${html}</body></html>`;
}

/** Mensaje que manda la interfaz: `{ pluginMessage }`. Devuelve `undefined` si no tiene esa forma. */
export function readUiMessage(data: unknown): { message: unknown } | undefined {
  if (typeof data !== 'object' || data === null || !('pluginMessage' in data)) return undefined;
  return { message: (data as { pluginMessage: unknown }).pluginMessage };
}
