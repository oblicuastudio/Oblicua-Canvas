import { type NodeId, rectsIntersect, Session, sequentialIds } from '@oblicua-canvas/core';
import { loadLayoutEngine } from '@oblicua-canvas/layout';
import { expect, it } from 'vitest';
import { TEMPLATES } from '../home/templates';
import { addAutoLayout } from './commands';

it('agregar auto-layout a las pantallas de las plantillas no mueve ni tapa nada', async () => {
  const engine = await loadLayoutEngine();
  let checked = 0;
  const moved: string[] = [];
  const hidden: string[] = [];
  for (const template of TEMPLATES.filter((t) => t.kind === 'design' && t.id !== 'demo')) {
    const session = Session.fromFile(await template.build(), { idGenerator: sequentialIds('x') });
    session.setLayoutEngine(engine);
    const { doc } = session;
    for (const page of doc.pages()) {
      for (const frame of [...doc.childrenOf(page)] as NodeId[]) {
        const node = doc.get(frame);
        if (node?.type !== 'frame' || node.layout) continue;
        const leaves = doc.descendants(frame).filter((id) => doc.childrenOf(id).length === 0);
        const before = leaves.map((id) => doc.worldBounds(id));
        session.execute(addAutoLayout, { ids: [frame], name: 'Marco' });
        // Lo que estaba adelante de otra cosa sigue adelante.
        const after = new Map(doc.descendants(frame).map((id, rank) => [id, rank]));
        leaves.forEach((below, i) => {
          for (let j = i + 1; j < leaves.length; j++) {
            const [a, b, above] = [before[i], before[j], leaves[j] as NodeId];
            if (!a || !b || !rectsIntersect(a, b)) continue;
            if ((after.get(below) ?? 0) > (after.get(above) ?? 0)) {
              hidden.push(
                `${node.name}: ${doc.get(above)?.name} quedó detrás de ${doc.get(below)?.name}`,
              );
            }
          }
        });
        leaves.forEach((id, i) => {
          const [a, b] = [before[i], doc.worldBounds(id)];
          if (!a || !b) return;
          checked++;
          const far = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
          if (far > 2)
            moved.push(
              `${template.id}/${node.name}/${doc.get(id)?.type}:${doc.get(id)?.name} ${[a.x, a.y, a.width, a.height].map(Math.round)} -> ${[b.x, b.y].map(Math.round)}`,
            );
        });
      }
    }
  }
  expect(checked).toBeGreaterThan(100);
  expect(moved).toEqual([]);
  expect(hidden).toEqual([]);
});
