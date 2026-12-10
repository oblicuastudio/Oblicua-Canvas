/**
 * En Cloudflare, Wrangler importa `web-extract.js` como texto (regla `Text` de wrangler.toml)
 * para evaluarlo dentro de la página. En Node se lee del disco.
 */
declare const source: string;
export default source;
