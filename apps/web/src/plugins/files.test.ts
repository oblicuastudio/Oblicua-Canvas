import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, readPluginFiles } from './files';

const file = (name: string, text: string) => new File([text], name);

describe('readPluginFiles', () => {
  it('indexa los archivos por nombre y se queda con .json, .js y .html', async () => {
    const files = await readPluginFiles([
      file('manifest.json', '{}'),
      file('code.js', 'oblicua.notify("x")'),
      file('ui.html', '<p>hola</p>'),
      file('LEEME.md', '# no'),
      file('icono.png', 'x'),
    ]);
    expect([...files.keys()].sort()).toEqual(['code.js', 'manifest.json', 'ui.html']);
    expect(files.get('code.js')).toBe('oblicua.notify("x")');
  });

  it('suma la ruta relativa si el navegador la da (carpeta del plugin)', async () => {
    const code = file('code.js', 'x');
    Object.defineProperty(code, 'webkitRelativePath', { value: 'mi-plugin/src/code.js' });
    const files = await readPluginFiles([code]);
    expect(files.get('src/code.js')).toBe('x');
    expect(files.get('code.js')).toBe('x');
  });

  it('rechaza nombres repetidos y archivos enormes', async () => {
    await expect(readPluginFiles([file('a.js', '1'), file('a.js', '2')])).rejects.toThrow(
      /dos archivos/,
    );
    const big = file('big.js', '');
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
    await expect(readPluginFiles([big])).rejects.toThrow(/2 MB/);
  });
});
