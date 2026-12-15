import { useLingui } from '@lingui/react/macro';
import { collectionsOf, type Session, variablesOf } from '@oblicua-canvas/core';
import type { Variable, VariableValue } from '@oblicua-canvas/format';
import { Button, EmptyState } from '@oblicua-canvas/ui';
import { Braces, Hash, Table2, ToggleLeft, Type } from 'lucide-react';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion } from '../document';
import { colorCss } from './properties/VariablePicker';
import { toHex } from './properties/values';

/**
 * Pestaña "Variables" del panel derecho (ADR 0075): las variables del archivo de un vistazo,
 * por colección, con su valor en el modo por defecto. Se editan en la tabla de variables.
 */
export function VariablesTab({ session }: { session: Session }) {
  const { t } = useLingui();
  useDocumentVersion(session);
  const collections = collectionsOf(session.doc);
  const variables = variablesOf(session.doc);
  const openTable = () => useViewStore.getState().setVariablesOpen(true);

  if (collections.length === 0) {
    return (
      <div className="variables-tab">
        <EmptyState
          icon={<Braces />}
          title={t`Todavía no hay variables`}
          description={t`Guarda colores, números y textos con nombre para usarlos en todo el archivo, con modos como claro y oscuro.`}
        />
        <Button variant="primary" onPress={openTable} className="variables-tab__open">
          {t`Crear variables`}
        </Button>
      </div>
    );
  }

  return (
    <div className="variables-tab">
      {collections.map((collection) => {
        const items = variables.filter((variable) => variable.collectionId === collection.id);
        return (
          <section key={collection.id} className="variables-tab__collection">
            <h3 className="variables-tab__title">
              {collection.name}
              <span className="variables-tab__count">{items.length}</span>
            </h3>
            <ul className="variables-tab__list">
              {items.map((variable) => (
                <li key={variable.id} className="variables-tab__row">
                  <Swatch
                    variable={variable}
                    value={variable.valuesByMode[collection.defaultModeId]}
                  />
                  <span className="variables-tab__name">{variable.name}</span>
                  <span className="variables-tab__value">
                    {describe(variable.valuesByMode[collection.defaultModeId], variables)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <Button onPress={openTable} className="variables-tab__open">
        <Table2 size={14} aria-hidden="true" />
        {t`Editar en la tabla`}
      </Button>
    </div>
  );
}

const ICONS = { number: Hash, string: Type, boolean: ToggleLeft } as const;

function Swatch({ variable, value }: { variable: Variable; value: VariableValue | undefined }) {
  if (variable.type === 'color') {
    const color = typeof value === 'object' && value !== null && 'r' in value ? value : undefined;
    return (
      <span
        className="variables-tab__swatch"
        aria-hidden="true"
        style={color ? { background: colorCss(color) } : undefined}
      />
    );
  }
  const Icon = ICONS[variable.type];
  return <Icon className="variables-tab__icon" aria-hidden="true" />;
}

/** El valor para leer: el hex de un color, el nombre de la variable de un alias. */
function describe(value: VariableValue | undefined, variables: readonly Variable[]): string {
  if (value === undefined) return '—';
  if (typeof value === 'object' && value !== null) {
    if ('alias' in value) {
      return `→ ${variables.find((item) => item.id === value.alias)?.name ?? '?'}`;
    }
    return toHex(value);
  }
  return String(value);
}
