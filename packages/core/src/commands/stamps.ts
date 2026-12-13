/**
 * Sellos y reacciones de la Pizarra (ADR 0066), como los de FigJam: un círculo de color con un
 * ícono blanco. Los íconos son los de Lucide (licencia ISC), en su caja de 24 × 24 y trazados
 * de 2 px; así se ven igual en el lienzo, en la interfaz y en las exportaciones, sin depender
 * de una fuente de emojis. El sello guardado lo arma `createStamp` (paquete de vectores).
 */

export const STAMPS = [
  'like',
  'heart',
  'check',
  'cross',
  'question',
  'idea',
  'fire',
  'party',
] as const;
export type Stamp = (typeof STAMPS)[number];

export interface StampLook {
  /** Color del círculo. */
  color: { r: number; g: number; b: number; a: number };
  /** Trazados del ícono (atributo `d` de SVG), en una caja de 24 × 24. */
  paths: readonly string[];
}

const rgb = (hex: number) => ({
  r: ((hex >> 16) & 255) / 255,
  g: ((hex >> 8) & 255) / 255,
  b: (hex & 255) / 255,
  a: 1,
});

export const STAMP_LOOKS: Readonly<Record<Stamp, StampLook>> = {
  like: {
    color: rgb(0x2f73f2),
    paths: [
      'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88',
      'M7 10v12',
    ],
  },
  heart: {
    color: rgb(0xe5484d),
    paths: [
      'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
    ],
  },
  check: { color: rgb(0x1f9d61), paths: ['M20 6 9 17l-5-5'] },
  cross: { color: rgb(0x5b5866), paths: ['M18 6 6 18', 'm6 6 12 12'] },
  question: {
    color: rgb(0x7c5cff),
    paths: ['M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', 'M12 17h.01'],
  },
  idea: {
    color: rgb(0xe8a10c),
    paths: [
      'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5',
      'M9 18h6',
      'M10 22h4',
    ],
  },
  fire: {
    color: rgb(0xf76b15),
    paths: [
      'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4',
    ],
  },
  party: {
    color: rgb(0xe93d82),
    paths: [
      'M10 2.015a3 3 0 0 1 .836 3.216',
      'M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2',
      'M15 2h.01',
      'M21 16h.01',
      'M22 11.764a3 3 0 0 0-4.246.247',
      'M22 7h.01',
      'M3.828 15.828 8.13 20.13',
      'm5.46 11.462 7.001 7',
      'M6 3h.01',
      'M6.591 8.465a1 1 0 0 1 1.585-.249l7.595 7.454a1 1 0 0 1-.341 1.646l-12.134 4.68A1 1 0 0 1 2 20.713L6.54 8.579z',
    ],
  },
};

/** Lado del círculo de un sello. */
export const STAMP_SIZE = 44;

export function isStamp(value: string): value is Stamp {
  return (STAMPS as readonly string[]).includes(value);
}
