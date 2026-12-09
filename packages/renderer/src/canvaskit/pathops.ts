import type { BooleanOperation } from '@oblicua-canvas/format';
import type { PathBoolean, PathCommand, PathData } from '@oblicua-canvas/vector';
import type { CanvasKit, Path } from 'canvaskit-wasm';
import { toSkPath } from './convert';

/**
 * Operaciones booleanas con PathOps de Skia (las mismas que usa Figma conceptualmente):
 * cada operando se une en un solo path y después se combinan en orden.
 */
export function canvasKitPathBoolean(ck: CanvasKit): PathBoolean {
  const ops: Record<BooleanOperation, ReturnType<typeof opOf>> = {
    union: opOf(ck, 'union'),
    subtract: opOf(ck, 'subtract'),
    intersect: opOf(ck, 'intersect'),
    exclude: opOf(ck, 'exclude'),
  };
  return (operation, operands) => {
    const paths = operands
      .map((areas) => operandPath(ck, areas))
      .filter((path): path is Path => path !== undefined);
    const [first, ...rest] = paths;
    if (!first) return [];
    let result = first;
    for (const path of rest) {
      const combined = ck.Path.MakeFromOp(result, path, ops[operation]);
      path.delete();
      if (combined) {
        result.delete();
        result = combined;
      }
    }
    const data = fromSkPath(ck, result);
    result.delete();
    return data.commands.length > 0 ? [data] : [];
  };
}

function opOf(ck: CanvasKit, operation: BooleanOperation) {
  switch (operation) {
    case 'union':
      return ck.PathOp.Union;
    case 'subtract':
      return ck.PathOp.Difference;
    case 'intersect':
      return ck.PathOp.Intersect;
    case 'exclude':
      return ck.PathOp.XOR;
  }
}

/** Un operando (varias áreas, cada una con su regla) como un solo path. */
function operandPath(ck: CanvasKit, areas: readonly PathData[]): Path | undefined {
  let result: Path | undefined;
  for (const area of areas) {
    const path = toSkPath(ck, area.commands, area.fillRule);
    if (!path) continue;
    if (!result) {
      result = path;
      continue;
    }
    const combined = ck.Path.MakeFromOp(result, path, ck.PathOp.Union);
    path.delete();
    if (combined) {
      result.delete();
      result = combined;
    }
  }
  return result;
}

/**
 * Path de Skia a comandos neutrales. Las cuadráticas pasan a cúbicas exactas y las cónicas
 * (arcos) a cúbicas aproximadas, con el factor 4w / (3(1 + w)) que es exacto para w = 1 y
 * da el 0,5523 clásico en un cuarto de círculo.
 */
export function fromSkPath(ck: CanvasKit, path: Path): PathData {
  const cmds = path.toCmds();
  const commands: PathCommand[] = [];
  let x = 0;
  let y = 0;
  let i = 0;
  const at = (offset: number) => cmds[i + offset] ?? 0;
  while (i < cmds.length) {
    const verb = cmds[i];
    if (verb === ck.MOVE_VERB) {
      x = at(1);
      y = at(2);
      commands.push(['M', x, y]);
      i += 3;
    } else if (verb === ck.LINE_VERB) {
      x = at(1);
      y = at(2);
      commands.push(['L', x, y]);
      i += 3;
    } else if (verb === ck.QUAD_VERB || verb === ck.CONIC_VERB) {
      const [cx, cy, ex, ey] = [at(1), at(2), at(3), at(4)];
      const w = verb === ck.CONIC_VERB ? at(5) : 1;
      const k = (4 * w) / (3 * (1 + w));
      commands.push([
        'C',
        x + (cx - x) * k,
        y + (cy - y) * k,
        ex + (cx - ex) * k,
        ey + (cy - ey) * k,
        ex,
        ey,
      ]);
      x = ex;
      y = ey;
      i += verb === ck.CONIC_VERB ? 6 : 5;
    } else if (verb === ck.CUBIC_VERB) {
      commands.push(['C', at(1), at(2), at(3), at(4), at(5), at(6)]);
      x = at(5);
      y = at(6);
      i += 7;
    } else if (verb === ck.CLOSE_VERB) {
      commands.push(['Z']);
      i += 1;
    } else {
      break;
    }
  }
  const evenOdd = path.getFillType() === ck.FillType.EvenOdd;
  return { commands, fillRule: evenOdd ? 'evenodd' : 'nonzero' };
}
