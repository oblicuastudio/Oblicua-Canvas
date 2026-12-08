import { describe, expect, it } from 'vitest';
import { measureBetween } from './measure';

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const distances = (a: ReturnType<typeof rect>, b: ReturnType<typeof rect>) =>
  measureBetween(a, b).map((m) => `${m.axis}:${m.distance}`);

describe('medidas entre capas', () => {
  it('el espacio entre dos capas separadas, en cada eje', () => {
    expect(distances(rect(0, 0, 10, 10), rect(30, 0, 10, 10))).toEqual(['x:20']);
    expect(distances(rect(30, 0, 10, 10), rect(0, 0, 10, 10))).toEqual(['x:20']);
    expect(distances(rect(0, 0, 10, 10), rect(0, 25, 10, 10))).toEqual(['y:15']);
    expect(distances(rect(0, 0, 10, 10), rect(20, 40, 10, 10))).toEqual(['x:10', 'y:30']);
  });

  it('la línea va por el centro del tramo que comparten', () => {
    const [line] = measureBetween(rect(0, 0, 10, 20), rect(30, 10, 10, 20));
    expect(line).toMatchObject({ from: { x: 10, y: 15 }, to: { x: 30, y: 15 } });
  });

  it('una capa dentro de otra: de cada borde al del contenedor', () => {
    expect(distances(rect(10, 20, 30, 40), rect(0, 0, 100, 100))).toEqual([
      'x:10',
      'x:60',
      'y:20',
      'y:40',
    ]);
    // Al revés (el puntero sobre algo que está dentro de la selección), lo mismo.
    expect(distances(rect(0, 0, 100, 100), rect(10, 20, 30, 40))).toHaveLength(4);
  });

  it('pegadas o superpuestas sin contenerse: nada que medir en ese eje', () => {
    expect(distances(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toEqual([]);
    expect(distances(rect(0, 0, 10, 10), rect(5, 5, 10, 10))).toEqual([]);
  });
});
