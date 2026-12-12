import type { NodePropsOf } from '@oblicua-canvas/format';
import { describe, expect, it } from 'vitest';
import { createNode, updateNodes } from '../commands/nodes';
import { transformNodes } from '../commands/transform';
import { scaling } from '../geometry/matrix';
import { sequentialIds } from '../ids';
import { Session } from './session';
import type { TextMeasurer } from './text';

/** Medidor de prueba: 10 px por carácter de la línea más larga y 20 px por línea. */
class FakeMeasurer implements TextMeasurer {
  calls = 0;
  measure(node: NodePropsOf<'text'>) {
    this.calls++;
    const lines = node.characters.split('\n');
    const scale = node.style.fontSize / 16;
    if (node.autoResize === 'height') {
      const perLine = Math.max(1, Math.floor(node.size.width / (10 * scale)));
      const count = lines.reduce(
        (sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)),
        0,
      );
      return { width: node.size.width, height: count * 20 * scale };
    }
    const longest = Math.max(...lines.map((line) => line.length));
    return { width: longest * 10 * scale, height: lines.length * 20 * scale };
  }
}

function setup() {
  const measurer = new FakeMeasurer();
  const session = Session.create({ idGenerator: sequentialIds('m'), textMeasurer: measurer });
  const id = session.execute(createNode, {
    type: 'text',
    props: { characters: 'Hola', size: { width: 1, height: 1 } },
  });
  return { session, measurer, id };
}

const sizeOf = (session: Session, id: string) => {
  const node = session.doc.require(id);
  return node.type === 'text' ? node.size : undefined;
};

describe('tamaño automático de los textos', () => {
  it('al crear un texto de ancho automático se guarda lo que ocupa', () => {
    const { session, id } = setup();
    expect(sizeOf(session, id)).toEqual({ width: 40, height: 20 });
    // Es parte del mismo paso: deshacer lo quita todo.
    session.undo();
    expect(session.doc.has(id)).toBe(false);
  });

  it('cambiar el texto o el estilo vuelve a medir, en el mismo paso del historial', () => {
    const { session, id } = setup();
    session.execute(updateNodes, { ids: [id], props: { characters: 'Hola\nmundo!' } });
    expect(sizeOf(session, id)).toEqual({ width: 60, height: 40 });
    session.execute(updateNodes, {
      ids: [id],
      props: { style: { ...(session.doc.require(id) as NodePropsOf<'text'>).style, fontSize: 32 } },
    });
    expect(sizeOf(session, id)).toEqual({ width: 120, height: 80 });
    session.undo();
    expect(sizeOf(session, id)).toEqual({ width: 60, height: 40 });
    session.undo();
    expect(sizeOf(session, id)).toEqual({ width: 40, height: 20 });
  });

  it('en alto automático mide para su ancho; con tamaño fijo no mide', () => {
    const { session, id } = setup();
    session.execute(updateNodes, {
      ids: [id],
      props: { autoResize: 'height', size: { width: 30, height: 5 }, characters: 'Un texto' },
    });
    // 3 caracteres por línea: "Un " "tex" "to".
    expect(sizeOf(session, id)).toEqual({ width: 30, height: 60 });
    session.execute(updateNodes, { ids: [id], props: { autoResize: 'none' } });
    session.execute(updateNodes, { ids: [id], props: { characters: 'Un texto mucho más largo' } });
    expect(sizeOf(session, id)).toEqual({ width: 30, height: 60 });
  });

  it('redimensionar solo el ancho pasa a alto automático y mide el alto nuevo', () => {
    const { session, id } = setup();
    session.execute(updateNodes, { ids: [id], props: { characters: 'Hola mundo' } });
    expect(sizeOf(session, id)).toEqual({ width: 100, height: 20 });
    session.execute(transformNodes, { ids: [id], matrix: scaling(0.5, 1) });
    expect(session.doc.require(id)).toMatchObject({ autoResize: 'height' });
    expect(sizeOf(session, id)).toEqual({ width: 50, height: 40 });
  });

  it('solo mide lo que se edita: mover o cambiar otra cosa no vuelve a medir', () => {
    const { session, measurer, id } = setup();
    const before = measurer.calls;
    session.execute(updateNodes, { ids: [id], props: { opacity: 0.5, name: 'Título' } });
    expect(measurer.calls).toBe(before);
  });

  it('sin medidor, el tamaño queda como está; se puede conectar después', () => {
    const session = Session.create({ idGenerator: sequentialIds('s') });
    const id = session.execute(createNode, {
      type: 'text',
      props: { characters: 'Hola', size: { width: 1, height: 1 } },
    });
    expect(sizeOf(session, id)).toEqual({ width: 1, height: 1 });
    session.setTextMeasurer(new FakeMeasurer());
    session.execute(updateNodes, { ids: [id], props: { characters: 'Chau' } });
    expect(sizeOf(session, id)).toEqual({ width: 40, height: 20 });
  });

  it('los cambios remotos traen su tamaño: no se vuelven a medir', () => {
    const { session, measurer, id } = setup();
    const before = measurer.calls;
    session.applyRemote([{ op: 'set', id, key: 'characters', value: 'Remoto' }]);
    expect(measurer.calls).toBe(before);
    expect(sizeOf(session, id)).toEqual({ width: 40, height: 20 });
  });
});

describe('reacomodar al abrir', () => {
  it('mide los textos que quedaron viejos, sin entrar en el historial', () => {
    // Se edita sin medidor (como un archivo guardado antes de que cargaran las fuentes).
    const session = Session.create({ idGenerator: sequentialIds('r') });
    const id = session.execute(createNode, {
      type: 'text',
      props: { characters: 'Hola mundo', size: { width: 1, height: 1 } },
    });
    expect(sizeOf(session, id)).toEqual({ width: 1, height: 1 });
    const canUndo = session.history.canUndo;
    const origins: string[] = [];
    session.onChange((event) => origins.push(event.origin));

    session.setTextMeasurer(new FakeMeasurer());
    expect(session.reflow()).toBe(true);
    expect(sizeOf(session, id)).toEqual({ width: 100, height: 20 });
    expect(origins).toEqual(['local']);
    // Deshacer no vuelve al tamaño viejo: el reacomodo no es un paso.
    expect(session.history.canUndo).toBe(canUndo);
    expect(session.reflow()).toBe(false);
  });

  it('en solo lectura no cambia nada', () => {
    const session = Session.create({ idGenerator: sequentialIds('s') });
    const id = session.execute(createNode, {
      type: 'text',
      props: { characters: 'Hola', size: { width: 1, height: 1 } },
    });
    session.setTextMeasurer(new FakeMeasurer());
    session.setReadOnly(true);
    expect(session.reflow()).toBe(false);
    expect(sizeOf(session, id)).toEqual({ width: 1, height: 1 });
  });
});
