/**
 * Archivos de un plugin que elige la persona: el manifiesto, el código y la interfaz. Se
 * relacionan por nombre (en el manifiesto, `main` y `ui` son nombres simples).
 */

/** Tamaño máximo de un archivo del plugin (igual que en `@oblicua-canvas/plugin-api`). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

const ACCEPTED = /\.(json|js|html?)$/i;

/** Abre el selector de archivos (varios a la vez; `.json`, `.js` y `.html`). */
export function pickPluginFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.js,.html';
    input.multiple = true;
    input.style.display = 'none';
    document.body.append(input);
    let cancelTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = (files: File[]) => {
      clearTimeout(cancelTimer);
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish([...(input.files ?? [])]));
    // Firefox avisa `cancel` y enseguida `change` cuando sí se eligieron archivos: se espera un
    // momento antes de dar por cancelada la elección.
    input.addEventListener('cancel', () => {
      cancelTimer = setTimeout(() => finish([]), 500);
    });
    input.click();
  });
}

/**
 * Lee los archivos como texto y los indexa por nombre (y por ruta relativa, si el navegador la
 * da). Ignora los que no son `.json`, `.js` ni `.html`.
 */
export async function readPluginFiles(files: readonly File[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const file of files) {
    if (!ACCEPTED.test(file.name)) continue;
    if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} pesa más de 2 MB`);
    const text = await file.text();
    if (result.has(file.name)) throw new Error(`Hay dos archivos con el nombre ${file.name}`);
    result.set(file.name, text);
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (relative) {
      // "mi-plugin/src/code.js" → "src/code.js"
      const inside = relative.split('/').slice(1).join('/');
      if (inside && inside !== file.name) result.set(inside, text);
    }
  }
  return result;
}
