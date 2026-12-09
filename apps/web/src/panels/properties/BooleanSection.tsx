import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { booleanNodes, ModelError, type NodeId, type Session } from '@oblicua-canvas/core';
import type { BooleanOperation } from '@oblicua-canvas/format';
import {
  type LucideIcon,
  SquaresExclude,
  SquaresIntersect,
  SquaresSubtract,
  SquaresUnite,
} from 'lucide-react';
import { Button } from 'react-aria-components';
import { BOOLEAN_LABELS } from '../../shortcuts';

const ICONS: Record<BooleanOperation, LucideIcon> = {
  union: SquaresUnite,
  subtract: SquaresSubtract,
  intersect: SquaresIntersect,
  exclude: SquaresExclude,
};

const OPERATIONS = Object.keys(ICONS) as BooleanOperation[];

/**
 * Operaciones booleanas (como el menú de la barra de Figma): con varias capas las combina en
 * una operación booleana viva; con una elegida, le cambia la operación.
 */
export function BooleanSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const doc = session.doc;
  const only = ids.length === 1 ? doc.get(ids[0] as NodeId) : undefined;
  const current = only?.type === 'boolean' ? only.booleanOperation : undefined;
  if (ids.length < 2 && !current) return null;

  const apply = (operation: BooleanOperation) => {
    if (session.gestureActive) return;
    try {
      session.execute(booleanNodes, { ids, operation, name: i18n._(BOOLEAN_LABELS[operation]) });
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
    }
  };

  return (
    <section className="prop-section" aria-label={t`Operación booleana`}>
      <h3 className="prop-section__title">{t`Operación booleana`}</h3>
      <div className="boolean-bar">
        {OPERATIONS.map((operation) => {
          const Icon = ICONS[operation];
          return (
            <Button
              key={operation}
              className="icon-button"
              aria-label={i18n._(BOOLEAN_LABELS[operation])}
              {...(current === undefined ? {} : { 'aria-pressed': current === operation })}
              onPress={() => apply(operation)}
            >
              <Icon aria-hidden="true" />
            </Button>
          );
        })}
      </div>
    </section>
  );
}
