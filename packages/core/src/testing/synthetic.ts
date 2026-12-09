import { FORMAT_VERSION, OblicuaFile } from '@oblicua-canvas/format';

/**
 * Documento sintético de aproximadamente `count` nodos para benchmarks: una página con
 * marcos en grilla, cada uno con 99 rectángulos (y algunas elipses y textos).
 * Los ids son deterministas (`s1`, `s2`, …).
 */
export function makeSyntheticFile(count: number): OblicuaFile {
  let next = 0;
  const id = () => `s${++next}`;
  const perFrame = 99;
  const frameCount = Math.max(1, Math.ceil((count - 2) / (perFrame + 1)));
  const columns = Math.ceil(Math.sqrt(frameCount));

  const frames = Array.from({ length: frameCount }, (_, f) => {
    const children = Array.from({ length: perFrame }, (_, i) => {
      const x = (i % 10) * 40;
      const y = Math.floor(i / 10) * 40;
      const kind = i % 11 === 0 ? 'ellipse' : i % 17 === 0 ? 'text' : 'rectangle';
      return {
        id: id(),
        type: kind,
        name: `${kind} ${i + 1}`,
        transform: [1, 0, 0, 1, x, y],
        size: { width: 32, height: 32 },
        fills: [{ type: 'solid', color: { r: (i % 10) / 10, g: 0.4, b: 0.8 } }],
        ...(kind === 'text' ? { characters: `Texto ${i}` } : {}),
      };
    });
    return {
      id: id(),
      type: 'frame',
      name: `Marco ${f + 1}`,
      transform: [1, 0, 0, 1, (f % columns) * 440, Math.floor(f / columns) * 440],
      size: { width: 400, height: 400 },
      fills: [{ type: 'solid', color: { r: 1, g: 1, b: 1 } }],
      children,
    };
  });

  return OblicuaFile.parse({
    formatVersion: FORMAT_VERSION,
    document: {
      id: id(),
      type: 'document',
      name: `Sintético de ${count} nodos`,
      children: [{ id: id(), type: 'page', name: 'Página 1', children: frames }],
    },
  });
}
