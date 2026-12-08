import { useLingui } from '@lingui/react/macro';
import {
  bindComponentProperty,
  type Command,
  isInstanceCopy,
  ModelError,
  type NodeId,
  propertyDefinitionsOf,
  propertyOwnerOf,
  type Session,
  setComponentProperty,
  setInstanceProperty,
} from '@oblik/core';
import type { ComponentPropertyDefinition } from '@oblik/format';
import { Select } from '@oblik/ui';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, Checkbox, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';

function run<A>(session: Session, command: Command<A, unknown>, args: A): void {
  if (session.gestureActive) return;
  try {
    session.execute(command, args);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
  }
}

type PropertyType = ComponentPropertyDefinition['type'];

/** Todos los componentes del documento; una variante lleva el nombre de su conjunto delante. */
export function componentOptions(
  session: Session,
  fallback: string,
  exclude?: (id: NodeId) => boolean,
): { id: NodeId; label: string }[] {
  const doc = session.doc;
  return [...doc.ids()]
    .filter((id) => doc.get(id)?.type === 'component' && !exclude?.(id))
    .map((id) => {
      const name = doc.get(id)?.name || fallback;
      const parent = doc.parentOf(id);
      const set = parent !== undefined && doc.get(parent)?.type === 'componentSet' ? parent : null;
      return { id, label: set === null ? name : `${doc.get(set)?.name ?? ''} / ${name}` };
    });
}

/** Campo de texto que confirma con Enter o al salir (un solo paso del historial). */
function CommitTextField({
  label,
  caption,
  value,
  onCommit,
}: {
  /** Nombre accesible del campo. */
  label: string;
  /** Texto visible junto al campo (si no, solo el nombre accesible). */
  caption?: string;
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    setDraft(undefined);
    if (draft !== value) onCommit(draft);
  };
  return (
    <label className="text-field property-field">
      {caption ? <span className="text-field__label">{caption}</span> : null}
      <input
        className="text-field__input"
        aria-label={label}
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          else if (event.key === 'Escape') setDraft(undefined);
        }}
        onBlur={commit}
      />
    </label>
  );
}

// ── Definir propiedades (componente o conjunto) ───────────────────────────────

/** El componente (o conjunto) que guarda las propiedades de `id`. */
function ownerOf(session: Session, id: NodeId): NodeId {
  return session.doc.get(id)?.type === 'componentSet' ? id : propertyOwnerOf(session.doc, id);
}

/**
 * Propiedades de un componente o conjunto (como "Propiedades" de Figma): booleanas, de texto
 * y de intercambio de instancia, con su valor por defecto. Se vinculan a capas desde cada capa.
 */
export function ComponentPropertiesSection({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const doc = session.doc;
  const owner = ownerOf(session, id);
  const definitions = propertyDefinitionsOf(doc, owner);
  const names = Object.keys(definitions);

  // Los componentes de este mismo conjunto no sirven para intercambiar: se contendrían.
  const candidates = componentOptions(
    session,
    t`Componente`,
    (other) => other === owner || ownerOf(session, other) === owner,
  );

  const freeName = () => {
    let n = names.length + 1;
    while (names.includes(t`Propiedad ${n}`)) n++;
    return t`Propiedad ${n}`;
  };
  const add = (type: PropertyType) => {
    const name = freeName();
    const first = candidates[0];
    const definition: ComponentPropertyDefinition | undefined =
      type === 'boolean'
        ? { type, defaultValue: true }
        : type === 'text'
          ? { type, defaultValue: t`Texto` }
          : first
            ? { type, defaultValue: first.id }
            : undefined;
    if (definition) run(session, setComponentProperty, { componentId: owner, name, definition });
  };

  return (
    <section className="prop-section" aria-label={t`Propiedades`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Propiedades`}</h3>
        <MenuTrigger>
          <Button className="icon-button" aria-label={t`Agregar una propiedad`}>
            <Plus aria-hidden="true" />
          </Button>
          <Popover className="file-menu__popover" placement="bottom end">
            <Menu
              className="file-menu"
              aria-label={t`Tipo de propiedad`}
              disabledKeys={candidates.length === 0 ? ['instance-swap'] : []}
              onAction={(key) => add(key as PropertyType)}
            >
              <MenuItem id="boolean" className="file-menu__item">
                {t`Booleana`}
              </MenuItem>
              <MenuItem id="text" className="file-menu__item">
                {t`Texto`}
              </MenuItem>
              <MenuItem id="instance-swap" className="file-menu__item">
                {t`Intercambio de instancia`}
              </MenuItem>
            </Menu>
          </Popover>
        </MenuTrigger>
      </header>
      <ul className="paint-list">
        {names.map((name) => (
          <PropertyRow
            key={name}
            session={session}
            owner={owner}
            name={name}
            definition={definitions[name] as ComponentPropertyDefinition}
            names={names}
            candidates={candidates}
          />
        ))}
      </ul>
    </section>
  );
}

function PropertyRow({
  session,
  owner,
  name,
  definition,
  names,
  candidates,
}: {
  session: Session;
  owner: NodeId;
  name: string;
  definition: ComponentPropertyDefinition;
  names: readonly string[];
  candidates: readonly { id: NodeId; label: string }[];
}) {
  const { t } = useLingui();
  const typeLabel =
    definition.type === 'boolean'
      ? t`Booleana`
      : definition.type === 'text'
        ? t`Texto`
        : t`Intercambio de instancia`;
  const setDefinition = (next: ComponentPropertyDefinition) =>
    run(session, setComponentProperty, {
      componentId: owner,
      name,
      previousName: name,
      definition: next,
    });
  const rename = (next: string) => {
    const trimmed = next.trim();
    if (!trimmed || trimmed === name || names.includes(trimmed)) return;
    run(session, setComponentProperty, {
      componentId: owner,
      name: trimmed,
      previousName: name,
      definition,
    });
  };

  return (
    <li className="property-row">
      <div className="property-row__head">
        <CommitTextField label={t`Nombre de la propiedad ${name}`} value={name} onCommit={rename} />
        <Button
          className="icon-button"
          aria-label={t`Quitar la propiedad ${name}`}
          onPress={() => run(session, setComponentProperty, { componentId: owner, name })}
        >
          <Minus aria-hidden="true" />
        </Button>
      </div>
      <p className="property-row__type">{typeLabel}</p>
      {definition.type === 'boolean' ? (
        <Checkbox
          className="checkbox"
          aria-label={t`Valor por defecto de ${name}`}
          isSelected={definition.defaultValue}
          onChange={(defaultValue) => setDefinition({ type: 'boolean', defaultValue })}
        >
          <span className="checkbox__box" aria-hidden="true" />
          {t`Valor por defecto`}
        </Checkbox>
      ) : definition.type === 'text' ? (
        <CommitTextField
          label={t`Valor por defecto de ${name}`}
          caption={t`Valor por defecto`}
          value={definition.defaultValue}
          onCommit={(defaultValue) => setDefinition({ type: 'text', defaultValue })}
        />
      ) : (
        <Select
          label={t`Valor por defecto de ${name}`}
          hideLabel
          options={candidates}
          value={definition.defaultValue}
          onChange={(defaultValue) => setDefinition({ type: 'instance-swap', defaultValue })}
        />
      )}
    </li>
  );
}

// ── Valores en una instancia ──────────────────────────────────────────────────

/** Los controles de una instancia: una lista por propiedad de variante y un control por propiedad. */
export function InstancePropertyControls({
  session,
  id,
  variants,
}: {
  session: Session;
  id: NodeId;
  variants: readonly { name: string; values: readonly string[]; current: string }[];
}) {
  const { t } = useLingui();
  const doc = session.doc;
  const node = doc.get(id);
  if (node?.type !== 'instance') return null;
  const definitions = propertyDefinitionsOf(doc, node.componentId);
  const entries = Object.entries(definitions);
  if (variants.length === 0 && entries.length === 0) return null;
  const values = node.propertyValues ?? {};
  const components = componentOptions(session, t`Componente`);
  const set = (name: string, value: string | boolean) =>
    run(session, setInstanceProperty, { id, name, value });

  return (
    <div className="property-controls">
      {variants.map(({ name, values: options, current }) => (
        <Select
          key={`variant:${name}`}
          label={name}
          options={options.map((value) => ({ id: value, label: value }))}
          value={current}
          onChange={(value) => set(name, value)}
        />
      ))}
      {entries.map(([name, definition]) => {
        const value = values[name] ?? definition.defaultValue;
        if (definition.type === 'boolean') {
          return (
            <Checkbox
              key={name}
              className="checkbox"
              isSelected={value === true}
              onChange={(next) => set(name, next)}
            >
              <span className="checkbox__box" aria-hidden="true" />
              {name}
            </Checkbox>
          );
        }
        if (definition.type === 'text') {
          return (
            <CommitTextField
              key={name}
              label={name}
              caption={name}
              value={typeof value === 'string' ? value : definition.defaultValue}
              onCommit={(next) => set(name, next)}
            />
          );
        }
        return (
          <Select
            key={name}
            label={name}
            options={components}
            value={typeof value === 'string' ? value : definition.defaultValue}
            onChange={(next) => set(name, next)}
          />
        );
      })}
    </div>
  );
}

// ── Vincular una capa a una propiedad ─────────────────────────────────────────

const NONE = '__none__';

type BindKey = 'visible' | 'characters' | 'componentId';

/**
 * "Propiedad de componente": una capa dentro de un componente (que no sea una copia de
 * instancia) puede mostrarse u ocultarse, cambiar su texto o su componente según una
 * propiedad del componente.
 */
export function PropertyBindingSection({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const doc = session.doc;
  const node = doc.get(id);
  if (!node || node.type === 'component' || node.type === 'componentSet' || isInstanceCopy(node)) {
    return null;
  }
  // El componente que contiene a la capa; las copias dentro de una instancia no se vinculan.
  let owner: NodeId | undefined;
  for (const ancestor of doc.ancestors(id)) {
    const type = doc.typeOf(ancestor);
    if (type === 'instance') return null;
    if (type === 'component') {
      owner = ancestor;
      break;
    }
  }
  if (owner === undefined) return null;

  const definitions = Object.entries(propertyDefinitionsOf(doc, owner));
  const refs = (node as { propertyRefs?: Partial<Record<BindKey, string>> }).propertyRefs ?? {};
  const options = (type: PropertyType) => [
    { id: NONE, label: t`Ninguna` },
    ...definitions.filter(([, d]) => d.type === type).map(([name]) => ({ id: name, label: name })),
  ];
  const control = (key: BindKey, label: string, type: PropertyType) => (
    <Select
      label={label}
      options={options(type)}
      value={refs[key] ?? NONE}
      onChange={(name) =>
        run(session, bindComponentProperty, { ids: [id], key, name: name === NONE ? '' : name })
      }
    />
  );

  return (
    <section className="prop-section" aria-label={t`Propiedad de componente`}>
      <h3 className="prop-section__title">{t`Propiedad de componente`}</h3>
      <div className="property-controls">
        {control('visible', t`Visibilidad`, 'boolean')}
        {node.type === 'text' ? control('characters', t`Texto`, 'text') : null}
        {node.type === 'instance' ? control('componentId', t`Componente`, 'instance-swap') : null}
      </div>
    </section>
  );
}
