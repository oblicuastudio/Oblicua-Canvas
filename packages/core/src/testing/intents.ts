import { jsonEqual } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { alignNodes, distributeNodes } from '../commands/align';
import { copyNodes, pasteNodes } from '../commands/clipboard';
import {
  type CreateNodeArgs,
  createNode,
  createPage,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  moveNodes,
  reorderNodes,
  translateNodes,
  ungroupNodes,
  updateNodes,
} from '../commands/nodes';
import { replaceText, setTextRangeStyle } from '../commands/text';
import { transformNodes } from '../commands/transform';
import {
  createCollection,
  createStyle,
  createVariable,
  updateCollection,
  updateVariable,
} from '../components/token-commands';
import { collectionsOf, variablesOf } from '../components/tokens';
import { multiply, rotation, scaling, translation } from '../geometry/matrix';
import { ModelError } from '../model/errors';
import type { Session } from '../session/session';

const ratio = fc.double({ min: 0, max: 0.999, noNaN: true });
const picks = fc.array(ratio, { minLength: 1, maxLength: 3 });
const coord = fc.integer({ min: -200, max: 200 });

/**
 * Intención aleatoria de edición. Los números entre 0 y 1 eligen nodos y contenedores
 * del documento en el momento de ejecutarla, así cualquier secuencia es aplicable.
 */
export const intentArbitrary = fc.oneof(
  fc.record({
    kind: fc.constant('create' as const),
    type: fc.constantFrom('rectangle', 'ellipse', 'frame', 'text', 'star' as const),
    parent: ratio,
    x: coord,
    y: coord,
    size: fc.integer({ min: 0, max: 300 }),
  }),
  fc.record({ kind: fc.constant('delete' as const), picks }),
  fc.record({
    kind: fc.constant('update' as const),
    pick: ratio,
    prop: fc.constantFrom('opacity', 'name', 'visible', 'transform', 'size'),
    value: ratio,
  }),
  fc.record({ kind: fc.constant('translate' as const), picks, dx: coord, dy: coord }),
  fc.record({ kind: fc.constant('move' as const), picks, parent: ratio, index: fc.nat(5) }),
  fc.record({
    kind: fc.constant('transform' as const),
    picks,
    sx: fc.constantFrom(0, 0.5, 1, 2, -1),
    sy: fc.constantFrom(0.5, 1, 3),
    angle: fc.constantFrom(0, 0.3, 1.5),
    x: coord,
    y: coord,
  }),
  fc.record({ kind: fc.constant('paste' as const), picks, parent: ratio, dx: coord, dy: coord }),
  fc.record({
    kind: fc.constant('align' as const),
    picks,
    edge: fc.constantFrom('left', 'center', 'right', 'top', 'middle', 'bottom' as const),
    distribute: fc.boolean(),
  }),
  fc.record({ kind: fc.constant('duplicate' as const), picks }),
  fc.record({ kind: fc.constant('group' as const), container: ratio, picks }),
  fc.record({ kind: fc.constant('ungroup' as const), pick: ratio }),
  fc.record({
    kind: fc.constant('reorder' as const),
    picks,
    direction: fc.constantFrom('forward', 'backward', 'front', 'back' as const),
  }),
  fc.record({
    kind: fc.constant('type' as const),
    pick: ratio,
    a: ratio,
    b: ratio,
    text: fc.constantFrom('', 'a', 'ñandú', 'مرحبا', 'una\nlínea'),
    bold: fc.boolean(),
  }),
  fc.record({ kind: fc.constant('page' as const), switchTo: fc.option(ratio) }),
  fc.record({ kind: fc.constant('deletePage' as const), pick: ratio }),
  fc.record({
    kind: fc.constant('token' as const),
    action: fc.constantFrom(
      'collection',
      'mode',
      'variable',
      'rename',
      'value',
      'removeVariable',
      'removeCollection',
      'style',
    ),
    pick: ratio,
    value: ratio,
  }),
);

export type Intent = typeof intentArbitrary extends fc.Arbitrary<infer T> ? T : never;
export type IntentResult = 'accepted' | 'rejected';

function choose<T>(list: readonly T[], r: number): T | undefined {
  return list[Math.floor(r * list.length)];
}

/**
 * Ejecuta una intención sobre la sesión. Devuelve `rejected` si el modelo la rechazó;
 * en ese caso verifica que no haya quedado ningún cambio a medias (si quedó, lanza).
 */
export function performIntent(session: Session, step: Intent): IntentResult {
  const doc = session.doc;
  const page = session.currentPage;
  const nodes = doc.descendants(page);
  const containers = [page, ...nodes.filter((id) => ['frame', 'group'].includes(doc.typeOf(id)))];
  const several = (rs: readonly number[]) =>
    rs.map((r) => choose(nodes, r)).filter((id): id is string => id !== undefined);

  const before = session.toFile();
  try {
    switch (step.kind) {
      case 'create':
        session.execute(createNode, {
          type: step.type,
          parent: choose(containers, step.parent) ?? page,
          props: {
            size: { width: step.size, height: step.size / 2 },
            transform: [1, 0, 0, 1, step.x, step.y],
          },
        } as CreateNodeArgs);
        break;
      case 'delete':
        session.execute(deleteNodes, { ids: several(step.picks) });
        break;
      case 'update': {
        const id = choose(nodes, step.pick);
        if (!id) return 'rejected';
        const value = {
          opacity: step.value,
          name: `n${step.value.toFixed(3)}`,
          visible: step.value > 0.5,
          transform: [...rotation(step.value * 6).slice(0, 4), step.value * 100, -step.value * 50],
          size: { width: step.value * 300, height: step.value * 100 },
        }[step.prop];
        const props =
          step.prop === 'size' && !('size' in doc.require(id))
            ? { name: 'x' }
            : { [step.prop]: value };
        session.execute(updateNodes, { ids: [id], props });
        break;
      }
      case 'translate':
        session.execute(translateNodes, { ids: several(step.picks), dx: step.dx, dy: step.dy });
        break;
      case 'move':
        session.execute(moveNodes, {
          ids: several(step.picks),
          parent: choose(containers, step.parent) ?? page,
          index: step.index,
        });
        break;
      case 'transform': {
        // Escala y rotación alrededor de un punto de la página.
        const pivot = translation(step.x, step.y);
        const matrix = multiply(
          pivot,
          multiply(
            multiply(rotation(step.angle), scaling(step.sx, step.sy)),
            translation(-step.x, -step.y),
          ),
        );
        session.execute(transformNodes, { ids: several(step.picks), matrix });
        break;
      }
      case 'paste': {
        const payload = copyNodes(doc, several(step.picks));
        if (!payload) return 'rejected';
        session.execute(pasteNodes, {
          payload,
          parent: choose(containers, step.parent) ?? page,
          offset: { x: step.dx, y: step.dy },
        });
        break;
      }
      case 'align':
        if (step.distribute) {
          session.execute(distributeNodes, {
            ids: several([...step.picks, ...step.picks.map((r) => (r + 0.37) % 1)]),
            axis: step.edge === 'left' ? 'x' : 'y',
          });
        } else {
          session.execute(alignNodes, { ids: several(step.picks), edge: step.edge });
        }
        break;
      case 'duplicate':
        session.execute(duplicateNodes, { ids: several(step.picks) });
        break;
      case 'group': {
        const container = choose(containers, step.container) ?? page;
        const children = doc.childrenOf(container);
        const ids = step.picks.map((r) => choose(children, r)).filter((id) => id !== undefined);
        session.execute(groupNodes, { ids });
        break;
      }
      case 'ungroup': {
        const groups = nodes.filter((id) => doc.typeOf(id) === 'group');
        const id = choose(groups, step.pick);
        if (id) session.execute(ungroupNodes, { ids: [id] });
        break;
      }
      case 'reorder':
        session.execute(reorderNodes, { ids: several(step.picks), direction: step.direction });
        break;
      case 'type': {
        // Escribir o dar estilo a una parte de un texto.
        const texts = nodes.filter((id) => doc.typeOf(id) === 'text');
        const id = choose(texts, step.pick);
        const node = id ? doc.require(id) : undefined;
        if (!id || node?.type !== 'text') return 'rejected';
        const length = node.characters.length;
        const start = Math.floor(Math.min(step.a, step.b) * (length + 1));
        const end = Math.floor(Math.max(step.a, step.b) * (length + 1));
        if (step.bold && end > start) {
          session.execute(setTextRangeStyle, { id, start, end, patch: { fontWeight: 700 } });
        } else {
          session.execute(replaceText, { id, start, end, text: step.text });
        }
        break;
      }
      case 'page':
        if (step.switchTo === null) session.execute(createPage, { name: 'Otra' });
        else session.setCurrentPage(choose(doc.pages(), step.switchTo) ?? page);
        break;
      case 'deletePage': {
        const target = choose(doc.pages(), step.pick);
        if (target) session.execute(deleteNodes, { ids: [target] });
        break;
      }
      case 'token':
        performTokenIntent(session, step);
        break;
    }
    return 'accepted';
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    if (!jsonEqual(session.toFile(), before)) {
      throw new Error(`El comando "${step.kind}" se rechazó pero dejó cambios a medias`);
    }
    return 'rejected';
  }
}

/** Variables y estilos: colecciones, modos, variables y estilos de relleno (ADR 0046). */
function performTokenIntent(session: Session, step: Extract<Intent, { kind: 'token' }>): void {
  const doc = session.doc;
  const collection = choose(collectionsOf(doc), step.pick);
  const variable = choose(variablesOf(doc), step.pick);
  const name = `t${step.value.toFixed(3)}`;
  switch (step.action) {
    case 'collection':
      session.execute(createCollection, { name, modeName: 'Modo 1' });
      break;
    case 'mode':
      if (collection)
        session.execute(updateCollection, { collectionId: collection.id, addMode: name });
      break;
    case 'removeCollection':
      if (collection)
        session.execute(updateCollection, { collectionId: collection.id, remove: true });
      break;
    case 'variable':
      if (collection) {
        session.execute(createVariable, {
          collectionId: collection.id,
          name,
          type: 'number',
          value: step.value,
        });
      }
      break;
    case 'rename':
      if (variable) session.execute(updateVariable, { variableId: variable.id, name });
      break;
    case 'value': {
      const modes = collectionsOf(doc).find((item) => item.id === variable?.collectionId)?.modes;
      const mode = choose(modes ?? [], step.value);
      if (variable && mode) {
        session.execute(updateVariable, {
          variableId: variable.id,
          value: { modeId: mode.id, value: step.value },
        });
      }
      break;
    }
    case 'removeVariable':
      if (variable) session.execute(updateVariable, { variableId: variable.id, remove: true });
      break;
    case 'style': {
      const node = choose(doc.descendants(session.currentPage), step.pick);
      if (node) session.execute(createStyle, { id: node, kind: 'fill', name });
      break;
    }
  }
}
