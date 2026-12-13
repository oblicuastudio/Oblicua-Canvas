import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { STAMP_LOOKS, type Stamp } from '@oblicua-canvas/core';
import { cssColor } from './context-bar';

/** Nombre visible de cada sello. */
export const STAMP_LABELS: Readonly<Record<Stamp, MessageDescriptor>> = {
  like: msg`Me gusta`,
  heart: msg`Me encanta`,
  check: msg`Listo`,
  cross: msg`No`,
  question: msg`Pregunta`,
  idea: msg`Idea`,
  fire: msg`Genial`,
  party: msg`Festejo`,
};

/** El sello como en el lienzo: círculo de color con el ícono blanco (ADR 0066). */
export function StampBadge({ stamp, size = 24 }: { stamp: Stamp; size?: number }) {
  const look = STAMP_LOOKS[stamp];
  return (
    <svg viewBox="-10 -10 44 44" width={size} height={size} aria-hidden="true">
      <circle cx="12" cy="12" r="21" fill={cssColor(look.color)} stroke="#fff" strokeWidth="2" />
      {look.paths.map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
