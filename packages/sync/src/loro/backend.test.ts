import {
  collectionsOf,
  createCollection,
  createComponent,
  createNode,
  createStyle,
  createVariable,
  moveNodes,
  type Session,
  sequentialIds,
  setComponentProperty,
  stylesOf,
  updateCollection,
  updateNodes,
  updateVariable,
  variablesOf,
} from '@oblicua-canvas/core';
import {
  checkInvariants,
  exampleFile,
  intentArbitrary,
  performIntent,
} from '@oblicua-canvas/core/testing';
import { jsonEqual } from '@oblicua-canvas/format';
import fc from 'fast-check';
import { isContainer, LoroDoc } from 'loro-crdt';
import { describe, expect, it, vi } from 'vitest';
import { LoroBackend } from './backend';
import { documentRoot, nodesTree } from './document';
import { fileFromLoro, loroFromFile, openLoroSession } from './session';

/** Corridas del fuzzing de convergencia; OBLICUA_FUZZ_RUNS las aumenta para pruebas de estrés. */
const FUZZ_RUNS = Number(
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env
    .OBLICUA_FUZZ_RUNS ?? 150,
);

/** Par simulado: una sesión con su documento Loro y su bandeja de mensajes por destino. */
interface Peer {
  session: Session;
  doc: LoroDoc;
  outbox: Uint8Array[][];
  /** Errores de sincronización informados por el backend: tienen que quedar vacíos. */
  errors: unknown[];
}

/** Red en memoria entre `count` pares que parten del mismo documento. */
/** Todas las formas de asignar los ids de par 1, 2 y 3: Loro desempata la concurrencia por id de par. */
const PEER_ORDERS: readonly (readonly bigint[])[] = [
  [1n, 2n, 3n],
  [1n, 3n, 2n],
  [2n, 1n, 3n],
  [2n, 3n, 1n],
  [3n, 1n, 2n],
  [3n, 2n, 1n],
];

function network(count: number, peerIds: readonly bigint[] = PEER_ORDERS[0] ?? []): Peer[] {
  const snapshot = loroFromFile(exampleFile()).export({ mode: 'snapshot' });
  const peers: Peer[] = [];
  for (let i = 0; i < count; i++) {
    const doc = new LoroDoc();
    const peerId = peerIds[i];
    if (peerId !== undefined) doc.setPeerId(peerId);
    doc.import(snapshot);
    const errors: unknown[] = [];
    const { session } = openLoroSession(doc, {
      idGenerator: sequentialIds(`p${i}-`),
      onError: (error) => errors.push(error),
    });
    const peer: Peer = { session, doc, errors, outbox: Array.from({ length: count }, () => []) };
    doc.subscribeLocalUpdates((bytes) => {
      peer.outbox.forEach((queue, j) => {
        if (j !== i) queue.push(bytes);
      });
    });
    peers.push(peer);
  }
  return peers;
}

function deliverAll(peers: Peer[]): void {
  for (let round = 0; round < 50; round++) {
    let moved = false;
    peers.forEach((from) => {
      from.outbox.forEach((queue, j) => {
        const target = peers[j];
        while (target && queue.length > 0) {
          target.doc.import(queue.shift() as Uint8Array);
          moved = true;
        }
      });
    });
    if (!moved) return;
  }
  throw new Error('Los pares no dejaron de intercambiar mensajes');
}

/**
 * Diferencias legibles entre dos archivos: nodos que faltan, padres o posiciones distintas
 * y propiedades distintas. Vacío si son iguales.
 */
function differences(a: { document: unknown }, b: { document: unknown }): string[] {
  const flatten = (file: { document: unknown }) => {
    const nodes = new Map<
      string,
      { parent: string; index: number; props: Record<string, unknown> }
    >();
    const walk = (node: Record<string, unknown>, parent: string, index: number): void => {
      const { children, ...props } = node;
      nodes.set(String(node.id), { parent, index, props });
      ((children as Record<string, unknown>[] | undefined) ?? []).forEach((child, i) => {
        walk(child, String(node.id), i);
      });
    };
    walk(file.document as Record<string, unknown>, '', 0);
    return nodes;
  };
  const left = flatten(a);
  const right = flatten(b);
  const found: string[] = [];
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const x = left.get(id);
    const y = right.get(id);
    if (!x || !y) {
      found.push(`${id}: solo está en ${x ? 'el primero' : 'el segundo'}`);
      continue;
    }
    if (x.parent !== y.parent || x.index !== y.index) {
      found.push(`${id}: ubicación ${x.parent}[${x.index}] ≠ ${y.parent}[${y.index}]`);
    }
    for (const key of new Set([...Object.keys(x.props), ...Object.keys(y.props)])) {
      if (!jsonEqual(x.props[key], y.props[key])) {
        found.push(
          `${id}.${key}: ${JSON.stringify(x.props[key])} ≠ ${JSON.stringify(y.props[key])}`,
        );
      }
    }
  }
  return found;
}

/** El modelo de cada par tiene que ser un espejo exacto de su documento Loro. */
function expectMirror(peer: Peer): void {
  expect(
    peer.errors.map((error) => (error instanceof Error ? error.stack : String(error))),
  ).toEqual([]);
  expect(differences(peer.session.toFile(), fileFromLoro(peer.doc))).toEqual([]);
  expect(checkInvariants(peer.session.doc)).toEqual([]);
}

describe('LoroBackend: cambios locales', () => {
  it('cada cambio local queda en Loro', () => {
    const [peer] = network(1);
    if (!peer) return;
    peer.session.execute(createNode, {
      type: 'rectangle',
      props: { size: { width: 5, height: 5 } },
    });
    peer.session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.25 } });
    peer.session.execute(moveNodes, { ids: ['star00000001'], parent: 'page00000002' });
    peer.session.undo();
    expectMirror(peer);
  });

  it('con secuencias aleatorias, deshacer y rehacer, Loro y el modelo coinciden siempre', () => {
    const step = fc.oneof(
      { weight: 6, arbitrary: intentArbitrary.map((intent) => ({ kind: 'do' as const, intent })) },
      { weight: 2, arbitrary: fc.constant({ kind: 'undo' as const }) },
      { weight: 1, arbitrary: fc.constant({ kind: 'redo' as const }) },
    );
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 30 }), (steps) => {
        const [peer] = network(1);
        if (!peer) return;
        for (const s of steps) {
          if (s.kind === 'do') performIntent(peer.session, s.intent);
          else if (s.kind === 'undo') peer.session.undo();
          else peer.session.redo();
          expectMirror(peer);
        }
      }),
      { numRuns: 100 },
    );
    // Muchas secuencias con Loro: con la máquina cargada (E2E en paralelo) pasa de 5 s.
  }, 30_000);
});

describe('LoroBackend: recuperación', () => {
  it('si una reconciliación falla, lo informa y vuelve a sincronizar todo el árbol', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    const spy = vi
      .spyOn(LoroBackend.prototype as unknown as { reconcile: () => void }, 'reconcile')
      .mockImplementationOnce(() => {
        throw new Error('falla a propósito');
      });
    ana.session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.3 } });
    deliverAll([ana, beto]);
    spy.mockRestore();
    expect(beto.errors).toHaveLength(1);
    expect(differences(beto.session.toFile(), fileFromLoro(beto.doc))).toEqual([]);
    expect(beto.session.doc.require('rect00000001')).toMatchObject({ opacity: 0.3 });
  });
});

describe('LoroBackend: varias personas', () => {
  it('los cambios llegan a la otra persona sin entrar en su historial', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    ana.session.execute(updateNodes, { ids: ['rect00000001'], props: { opacity: 0.5 } });
    deliverAll([ana, beto]);
    expect(beto.session.doc.require('rect00000001')).toMatchObject({ opacity: 0.5 });
    expect(beto.session.history.canUndo).toBe(false);
    expectMirror(beto);
  });

  it('quitar una propiedad opcional (por ejemplo, el auto-layout) también llega', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    const layout = { mode: 'vertical', gap: 10 };
    ana.session.execute(updateNodes, { ids: ['frame0000001'], props: { layout } });
    deliverAll([ana, beto]);
    expect(beto.session.doc.require('frame0000001')).toMatchObject({
      layout: { mode: 'vertical' },
    });
    ana.session.execute(updateNodes, { ids: ['frame0000001'], props: { layout: undefined } });
    expect(
      'layout' in ana.session.doc.require('frame0000001') &&
        (ana.session.doc.require('frame0000001') as { layout?: unknown }).layout,
    ).toBeFalsy();
    deliverAll([ana, beto]);
    expect(
      (beto.session.doc.require('frame0000001') as { layout?: unknown }).layout,
    ).toBeUndefined();
    expect(ana.errors).toEqual([]);
    expect(beto.errors).toEqual([]);
    expectMirror(ana);
    expectMirror(beto);
  });

  it('movimientos concurrentes que formarían un ciclo terminan en un árbol válido', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    // Ana mete el marco dentro del vector… no: el marco dentro de una página nueva y el grupo afuera.
    ana.session.execute(moveNodes, { ids: ['group0000001'], parent: 'page00000001' });
    deliverAll([ana, beto]);
    ana.session.execute(moveNodes, { ids: ['frame0000001'], parent: 'group0000001' });
    beto.session.execute(moveNodes, { ids: ['group0000001'], parent: 'frame0000001' });
    deliverAll([ana, beto]);
    expectMirror(ana);
    expectMirror(beto);
    expect(jsonEqual(ana.session.toFile(), beto.session.toFile())).toBe(true);
  });

  it('borrar y mover el mismo nodo a la vez converge', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    ana.session.select(['star00000001']);
    ana.session.execute(moveNodes, { ids: ['star00000001'], parent: 'page00000002' });
    beto.session.execute(updateNodes, { ids: ['star00000001'], props: { name: 'Mía' } });
    deliverAll([ana, beto]);
    expect(jsonEqual(ana.session.toFile(), beto.session.toFile())).toBe(true);
    expectMirror(ana);
  });

  it('regresión: agrupar en un par y borrar en otro, con entrega parcial', () => {
    for (const peerIds of PEER_ORDERS) runScenario(steps(), peerIds);
    function steps(): Step[] {
      return [
        { kind: 'edit', peer: 0, intent: { kind: 'update', pick: 0, prop: 'opacity', value: 0 } },
        { kind: 'edit', peer: 2, intent: { kind: 'group', container: 0, picks: [0] } },
        { kind: 'edit', peer: 1, intent: { kind: 'delete', picks: [0] } },
        { kind: 'deliver', from: 1, to: 2, count: 1, shuffle: false },
        { kind: 'edit', peer: 0, intent: { kind: 'ungroup', pick: 0 } },
      ];
    }
  });

  it('regresión: dos personas deshacen el mismo borrado a la vez', () => {
    for (const peerIds of PEER_ORDERS) runScenario(steps(), peerIds);
    function steps(): Step[] {
      return [
        { kind: 'edit', peer: 1, intent: { kind: 'delete', picks: [0] } },
        { kind: 'undo', peer: 1 },
        { kind: 'edit', peer: 2, intent: { kind: 'delete', picks: [0] } },
        { kind: 'undo', peer: 2 },
      ];
    }
  });

  it('regresión: agrupar en un par mientras otro borra y deshace', () => {
    for (const peerIds of PEER_ORDERS) runScenario(steps(), peerIds);
    function steps(): Step[] {
      return [
        { kind: 'edit', peer: 1, intent: { kind: 'group', container: 0, picks: [0] } },
        { kind: 'edit', peer: 0, intent: { kind: 'delete', picks: [0] } },
        { kind: 'undo', peer: 0 },
      ];
    }
  });

  it('regresión: borrar, deshacer y rehacer mientras otro agrupa y desagrupa', () => {
    for (const peerIds of PEER_ORDERS) runScenario(steps(), peerIds);
    function steps(): Step[] {
      return [
        { kind: 'edit', peer: 2, intent: { kind: 'delete', picks: [0] } },
        { kind: 'undo', peer: 2 },
        { kind: 'redo', peer: 2 },
        { kind: 'edit', peer: 1, intent: { kind: 'group', container: 0, picks: [0] } },
        { kind: 'edit', peer: 1, intent: { kind: 'ungroup', pick: 0 } },
      ];
    }
  });

  it('tres pares con mensajes demorados, desordenados y cruzados convergen', {
    timeout: 600_000,
  }, () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...PEER_ORDERS),
        fc.array(stepArbitrary, { minLength: 1, maxLength: 40 }),
        (peerIds, steps) => runScenario(steps, peerIds),
      ),
      { numRuns: FUZZ_RUNS },
    );
  });
});

const peerIndex = fc.nat(2);
const stepArbitrary = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant('edit' as const),
      peer: peerIndex,
      intent: intentArbitrary,
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('undo' as const), peer: peerIndex }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('redo' as const), peer: peerIndex }) },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('deliver' as const),
      from: peerIndex,
      to: peerIndex,
      count: fc.integer({ min: 1, max: 4 }),
      shuffle: fc.boolean(),
    }),
  },
);
type Step = typeof stepArbitrary extends fc.Arbitrary<infer T> ? T : never;

/** Ejecuta pasos sobre tres pares y verifica espejo en cada paso y convergencia al final. */
function runScenario(steps: readonly Step[], peerIds?: readonly bigint[]): void {
  const peers = network(3, peerIds);
  for (const s of steps) {
    if (s.kind === 'deliver') {
      const queue = peers[s.from]?.outbox[s.to];
      const target = peers[s.to];
      if (!queue || !target || s.from === s.to) continue;
      const batch = queue.splice(0, s.count);
      if (s.shuffle) batch.reverse();
      for (const bytes of batch) target.doc.import(bytes);
      expectMirror(target);
      continue;
    }
    const peer = peers[s.peer];
    if (!peer) continue;
    if (s.kind === 'edit') performIntent(peer.session, s.intent);
    else if (s.kind === 'undo') peer.session.undo();
    else peer.session.redo();
    expectMirror(peer);
  }

  deliverAll(peers);
  const [first, ...rest] = peers;
  for (const peer of rest) {
    if (first) expect(differences(peer.session.toFile(), first.session.toFile())).toEqual([]);
  }
  for (const peer of peers) expectMirror(peer);
}

describe('LoroBackend: una versión más nueva del formato', () => {
  it('una propiedad desconocida no corta los demás cambios ni se pierde', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) throw new Error('faltan pares');
    // Ana usa una versión que ya tiene otra propiedad: la escribe junto con un cambio común.
    const page = ana.session.currentPage;
    const data = (peer: Peer) =>
      nodesTree(peer.doc)
        .getNodes({ withDeleted: false })
        .find((node) => node.data.get('id') === page)?.data;
    data(ana)?.set('delFuturo', 7);
    data(ana)?.set('name', 'Otra');
    ana.doc.commit();
    deliverAll([ana, beto]);
    expect(beto.errors).toEqual([]);
    expect(beto.session.doc.get(page)?.name).toBe('Otra');
    expect(data(beto)?.get('delFuturo')).toBe(7);
  });
});

describe('LoroBackend: variables, estilos y propiedades por id (ADR 0046)', () => {
  /** Ana crea una colección y la comparte; devuelve los dos pares y el id de la colección. */
  function withCollection() {
    const [ana, beto] = network(2);
    if (!ana || !beto) throw new Error('faltan pares');
    const collection = ana.session.execute(createCollection, { name: 'Tema', modeName: 'Claro' });
    deliverAll([ana, beto]);
    return { ana, beto, collection };
  }

  function converge(ana: Peer, beto: Peer): void {
    deliverAll([ana, beto]);
    expectMirror(ana);
    expectMirror(beto);
    expect(differences(ana.session.toFile(), beto.session.toFile())).toEqual([]);
  }

  const variables = (peer: Peer) => variablesOf(peer.session.doc);

  it('dos personas crean variables a la vez y quedan las dos', () => {
    const { ana, beto, collection } = withCollection();
    const rojo = { r: 1, g: 0, b: 0, a: 1 };
    ana.session.execute(createVariable, {
      collectionId: collection,
      name: 'Rojo',
      type: 'color',
      value: rojo,
    });
    beto.session.execute(createVariable, {
      collectionId: collection,
      name: 'Gap',
      type: 'number',
      value: 8,
    });
    converge(ana, beto);
    expect(
      variables(ana)
        .map((item) => item.name)
        .sort(),
    ).toEqual(['Gap', 'Rojo']);
  });

  it('renombrar y cambiar un valor de la misma variable a la vez conserva las dos cosas', () => {
    const { ana, beto, collection } = withCollection();
    const id = ana.session.execute(createVariable, {
      collectionId: collection,
      name: 'Gap',
      type: 'number',
      value: 8,
    });
    deliverAll([ana, beto]);
    const mode = collectionsOf(ana.session.doc)[0]?.defaultModeId ?? '';
    ana.session.execute(updateVariable, { variableId: id, name: 'Espacio' });
    beto.session.execute(updateVariable, { variableId: id, value: { modeId: mode, value: 16 } });
    converge(ana, beto);
    expect(variables(beto)[0]).toMatchObject({ name: 'Espacio', valuesByMode: { [mode]: 16 } });
  });

  it('dos modos agregados a la vez quedan, con los valores de cada uno', () => {
    const { ana, beto, collection } = withCollection();
    ana.session.execute(createVariable, {
      collectionId: collection,
      name: 'Gap',
      type: 'number',
      value: 8,
    });
    deliverAll([ana, beto]);
    ana.session.execute(updateCollection, { collectionId: collection, addMode: 'Oscuro' });
    beto.session.execute(updateCollection, { collectionId: collection, addMode: 'Alto contraste' });
    converge(ana, beto);
    const modes = collectionsOf(ana.session.doc)[0]?.modes ?? [];
    expect(modes.map((mode) => mode.name).sort()).toEqual(['Alto contraste', 'Claro', 'Oscuro']);
    expect(Object.keys(variables(ana)[0]?.valuesByMode ?? {}).sort()).toEqual(
      modes.map((mode) => mode.id).sort(),
    );
  });

  it('borrar una variable gana a cambiarla a la vez, y deshacer el borrado la recupera', () => {
    const { ana, beto, collection } = withCollection();
    const id = ana.session.execute(createVariable, {
      collectionId: collection,
      name: 'Gap',
      type: 'number',
      value: 8,
    });
    deliverAll([ana, beto]);
    ana.session.execute(updateVariable, { variableId: id, remove: true });
    beto.session.execute(updateVariable, { variableId: id, name: 'Espacio' });
    converge(ana, beto);
    expect(variables(beto)).toEqual([]);
    ana.session.undo();
    converge(ana, beto);
    expect(variables(beto).map((item) => item.id)).toEqual([id]);
  });

  it('dos estilos creados a la vez quedan los dos', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    ana.session.execute(createStyle, { id: 'rect00000001', kind: 'fill', name: 'Fondo' });
    beto.session.execute(createStyle, { id: 'rect00000001', kind: 'fill', name: 'Borde' });
    converge(ana, beto);
    expect(
      stylesOf(ana.session.doc)
        .map((style) => style.name)
        .sort(),
    ).toEqual(['Borde', 'Fondo']);
  });

  it('dos propiedades de componente agregadas a la vez quedan, en orden', () => {
    const [ana, beto] = network(2);
    if (!ana || !beto) return;
    const component = ana.session.execute(createComponent, {
      ids: ['frame0000001'],
      name: 'Botón',
    });
    ana.session.execute(setComponentProperty, {
      componentId: component,
      name: 'Etiqueta',
      definition: { type: 'text', defaultValue: 'Aceptar' },
    });
    deliverAll([ana, beto]);
    ana.session.execute(setComponentProperty, {
      componentId: component,
      name: 'Ícono',
      definition: { type: 'boolean', defaultValue: true },
    });
    beto.session.execute(setComponentProperty, {
      componentId: component,
      name: 'Deshabilitado',
      definition: { type: 'boolean', defaultValue: false },
    });
    converge(ana, beto);
    const node = ana.session.doc.require(component) as { propertyDefinitions: object };
    const names = Object.keys(node.propertyDefinitions);
    expect(names[0]).toBe('Etiqueta');
    expect([...names].sort()).toEqual(['Deshabilitado', 'Etiqueta', 'Ícono']);
  });

  it('un documento guardado con las listas enteras se lee y pasa a mapas al editarlo', () => {
    const file = exampleFile();
    const collection = {
      id: 'col1',
      name: 'Tema',
      modes: [{ id: 'm1', name: 'Claro' }],
      defaultModeId: 'm1',
    };
    const gap = {
      id: 'v1',
      name: 'Gap',
      collectionId: 'col1',
      type: 'number',
      valuesByMode: { m1: 8 },
      description: '',
    };
    const legacy = new LoroDoc();
    legacy.import(loroFromFile(file).export({ mode: 'snapshot' }));
    const root = documentRoot(legacy);
    root?.data.set('variableCollections', [collection]);
    root?.data.set('variables', [gap]);
    legacy.commit();
    const snapshot = legacy.export({ mode: 'snapshot' });

    const peers = [new LoroDoc(), new LoroDoc()].map((doc, i) => {
      doc.import(snapshot);
      const errors: unknown[] = [];
      const { session } = openLoroSession(doc, {
        idGenerator: sequentialIds(`p${i}-`),
        onError: (error) => errors.push(error),
      });
      const outbox: Uint8Array[][] = [[], []];
      doc.subscribeLocalUpdates((bytes) => outbox[1 - i]?.push(bytes));
      return { session, doc, errors, outbox } satisfies Peer;
    });
    const [ana, beto] = peers;
    if (!ana || !beto) return;
    expect(variables(ana)).toEqual([gap]);
    ana.session.execute(updateVariable, { variableId: 'v1', name: 'Espacio' });
    expect(isContainer(documentRoot(ana.doc)?.data.get('variables'))).toBe(true);
    converge(ana, beto);
    expect(variables(beto)[0]).toMatchObject({ name: 'Espacio', valuesByMode: { m1: 8 } });
  });
});
