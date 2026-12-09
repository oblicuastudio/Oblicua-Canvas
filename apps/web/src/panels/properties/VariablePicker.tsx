import { useLingui } from '@lingui/react/macro';
import {
  bindVariable,
  collectionsOf,
  modesAt,
  type NodeId,
  resolveVariable,
  type Session,
  variablesOf,
} from '@oblicua-canvas/core';
import type { Variable } from '@oblicua-canvas/format';
import { Unlink, Variable as VariableIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { runCommand } from './run-command';
import { WindowHeader } from './WindowHeader';

type ResolvedValue = NonNullable<ReturnType<typeof resolveVariable>>;

/** Fondo CSS de un color del modelo. */
export const colorCss = (color: { r: number; g: number; b: number; a: number }): string =>
  `rgb(${color.r * 255} ${color.g * 255} ${color.b * 255} / ${color.a})`;

/** El valor resuelto de una variable como texto corto (para mostrarlo junto a su nombre). */
export function valueText(value: ResolvedValue, labels: { yes: string; no: string }): string {
  if (typeof value === 'boolean') return value ? labels.yes : labels.no;
  if (typeof value === 'object') return '';
  return String(value);
}

export interface VariablePickerProps {
  session: Session;
  /** Solo se ofrecen variables de este tipo. */
  type: Variable['type'];
  /** La variable elegida hoy, si hay. */
  selected: string | undefined;
  /** Una variable que no se puede elegir (la que se está editando, para alias). */
  exclude?: string;
  /** Modos con los que se muestra cada valor (por colección). */
  modes?: Readonly<Record<string, string>>;
  /** Nombre accesible del botón (y del popover). */
  label: string;
  /** Texto del botón que quita la elección. */
  detachLabel: string;
  /** Si se da, el botón es un "chip" con este nombre en lugar de un ícono. */
  chip?: string;
  /** Se eligió una variable, o `''` para quitar la elección. */
  onPick: (variableId: string) => void;
}

/**
 * Botón con una lista de variables de un tipo, agrupadas por colección (como el selector de
 * variables de Figma). Sirve para vincular una propiedad y para apuntar un alias.
 */
export function VariablePicker({
  session,
  type,
  selected,
  exclude,
  modes = {},
  label,
  detachLabel,
  chip,
  onPick,
}: VariablePickerProps) {
  const { t } = useLingui();
  const doc = session.doc;
  const collections = collectionsOf(doc);
  const variables = variablesOf(doc).filter(
    (variable) => variable.type === type && variable.id !== exclude,
  );
  const labels = { yes: t`Verdadero`, no: t`Falso` };

  return (
    <DialogTrigger>
      {chip !== undefined ? (
        <Button className="variable-chip" aria-label={t`${chip}, ${label}`}>
          <VariableIcon aria-hidden="true" className="variable-chip__icon" />
          <span className="variable-chip__name">{chip}</span>
        </Button>
      ) : (
        <Button className="icon-button" aria-label={label} data-bound={selected ? '' : undefined}>
          <VariableIcon aria-hidden="true" />
        </Button>
      )}
      <Popover className="paint-popover variable-popover" placement="left top" offset={8}>
        <WindowHeader title={label} />
        <Dialog className="paint-popover__dialog" aria-label={label}>
          {({ close }) => (
            <div className="variable-list">
              {variables.length === 0 ? (
                <p className="prop-section__note">{t`No hay variables de este tipo.`}</p>
              ) : null}
              {collections.map((collection) => {
                const own = variables.filter((variable) => variable.collectionId === collection.id);
                if (own.length === 0) return null;
                return (
                  <section key={collection.id} className="variable-list__group">
                    <h4 className="variable-list__title">{collection.name}</h4>
                    {own.map((variable) => {
                      const value = resolveVariable(doc, variable.id, modes);
                      return (
                        <Button
                          key={variable.id}
                          className="variable-item"
                          data-selected={variable.id === selected ? '' : undefined}
                          onPress={() => {
                            onPick(variable.id);
                            close();
                          }}
                        >
                          {typeof value === 'object' && 'r' in value ? (
                            <span
                              aria-hidden="true"
                              className="variable-item__chip"
                              style={{ background: colorCss(value) }}
                            />
                          ) : null}
                          <span className="variable-item__name">{variable.name}</span>
                          {value !== undefined && typeof value !== 'object' ? (
                            <span aria-hidden="true" className="variable-item__value">
                              {valueText(value, labels)}
                            </span>
                          ) : null}
                        </Button>
                      );
                    })}
                  </section>
                );
              })}
              {selected ? (
                <Button
                  className="variable-item variable-item--detach"
                  onPress={() => {
                    onPick('');
                    close();
                  }}
                >
                  <Unlink aria-hidden="true" className="variable-item__icon" />
                  {detachLabel}
                </Button>
              ) : null}
            </div>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

// ── Vincular una propiedad de capas ────────────────────────────────────────────

/** La variable a la que están vinculadas todas esas capas en `key` (si es la misma). */
export function boundVariableId(
  session: Session,
  ids: readonly NodeId[],
  key: string,
): string | undefined {
  let found: string | undefined;
  for (const id of ids) {
    const node = session.doc.get(id) as { boundVariables?: Record<string, string> } | undefined;
    const bound = node?.boundVariables?.[key];
    if (bound === undefined) return undefined;
    if (found !== undefined && found !== bound) return undefined;
    found = bound;
  }
  return found;
}

/** Botón "Vincular a una variable" de una propiedad de las capas elegidas. */
export function BindVariable({
  session,
  ids,
  bindKey,
  type,
  chip = false,
  ariaLabel,
}: {
  session: Session;
  ids: readonly NodeId[];
  /** "fills/0", "opacity", "cornerRadius"… */
  bindKey: string;
  type: Variable['type'];
  /** Si está vinculada, mostrar el nombre de la variable en lugar del ícono. */
  chip?: boolean;
  /** Nombre accesible del botón (por defecto "Vincular a una variable"). */
  ariaLabel?: string;
}) {
  const { t } = useLingui();
  const bound = boundVariableId(session, ids, bindKey);
  const name = bound
    ? variablesOf(session.doc).find((variable) => variable.id === bound)?.name
    : '';
  const first = ids[0];
  const modes = first !== undefined ? modesAt(session.doc, first) : {};
  return (
    <VariablePicker
      session={session}
      type={type}
      selected={bound}
      modes={modes}
      label={ariaLabel ?? t`Vincular a una variable`}
      detachLabel={t`Desvincular`}
      {...(chip && name ? { chip: name } : {})}
      onPick={(variableId) => runCommand(session, bindVariable, { ids, key: bindKey, variableId })}
    />
  );
}

/**
 * Un campo que se puede vincular a una variable: el campo y el botón, o, ya vinculado, el
 * nombre de la variable en su lugar (editar a mano la desvincularía).
 */
export function Bindable({
  session,
  ids,
  bindKey,
  type,
  field,
  label,
}: {
  session: Session;
  ids: readonly NodeId[];
  bindKey: string;
  type: Variable['type'];
  field: ReactNode;
  /** Nombre accesible del botón. */
  label?: string;
}) {
  const bound = boundVariableId(session, ids, bindKey) !== undefined;
  return (
    <div className="bindable">
      {bound ? null : field}
      <BindVariable
        session={session}
        ids={ids}
        bindKey={bindKey}
        type={type}
        chip={bound}
        {...(label ? { ariaLabel: label } : {})}
      />
    </div>
  );
}
