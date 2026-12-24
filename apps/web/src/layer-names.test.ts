import { describe, expect, it } from 'vitest';
import { isAutomaticName } from './layer-names';

describe('nombres automáticos', () => {
  it('reconoce los de Canvas y los de Figma, y respeta los de la gente', () => {
    for (const name of ['', 'Marco 12', 'Rectángulo 3', 'Frame 427318912', 'Quadro 2', 'Vector']) {
      expect(isAutomaticName(name), name).toBe(true);
    }
    for (const name of ['Marco teórico', 'Botón 1', 'iPhone 17 Pro', 'Grupo de fotos', 'Línea A']) {
      expect(isAutomaticName(name), name).toBe(false);
    }
  });
});
