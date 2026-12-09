import { useLingui } from '@lingui/react/macro';
import {
  addVariant,
  type Command,
  combineAsVariants,
  createInstance,
  detachInstance,
  isInstanceCopy,
  ModelError,
  type NodeId,
  parseVariantName,
  resetInstance,
  type Session,
  swapInstance,
  updateNodes,
  variantProperties,
  variantSetOf,
} from '@oblicua-canvas/core';
import { Select, Button as UiButton } from '@oblicua-canvas/ui';
import { CodeXml, Component, Diamond, LayoutGrid } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'react-aria-components';
import { CommitTextField } from './CommitTextField';
import {
  ComponentPropertiesSection,
  componentOptions,
  InstancePropertyControls,
  PropertyBindingSection,
} from './ComponentProperties';

function run<A>(session: Session, command: Command<A, unknown>, args: A): void {
  if (session.gestureActive) return;
  try {
    session.execute(command, args);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
  }
}

/**
 * Componente, conjunto de variantes o instancia elegidos (como el panel de Figma): del
 * componente, crear una instancia o agregar una variante; del conjunto, sus propiedades de
 * variante; de una instancia, su componente, sus propiedades y cómo restablecerla o
 * desacoplarla. Con varios componentes, "Combinar como variantes". Una capa dentro de un
 * componente puede vincularse a una propiedad del componente.
 */
export function ComponentSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const doc = session.doc;
  if (ids.length > 1) {
    const sameParent = new Set(ids.map((id) => doc.parentOf(id))).size === 1;
    if (!sameParent || ids.some((id) => doc.get(id)?.type !== 'component')) return null;
    return <CombineSection session={session} ids={ids} />;
  }
  const id = ids[0] as NodeId;
  const node = doc.get(id);
  if (node?.type === 'component') {
    // Una variante usa el componente de código de su conjunto.
    const inSet = doc.get(doc.parentOf(id) ?? '')?.type === 'componentSet';
    return (
      <>
        <ComponentActions session={session} id={id} />
        <ComponentPropertiesSection session={session} id={id} />
        {inSet ? null : (
          <CodeBindingsSection key={bindingsKey(session, id)} session={session} id={id} />
        )}
      </>
    );
  }
  if (node?.type === 'componentSet') {
    return (
      <>
        <SetSection session={session} id={id} />
        <ComponentPropertiesSection session={session} id={id} />
        <CodeBindingsSection key={bindingsKey(session, id)} session={session} id={id} />
      </>
    );
  }
  if (node?.type === 'instance' && !isInstanceCopy(node)) {
    return (
      <>
        <InstanceSection session={session} id={id} />
        <PropertyBindingSection session={session} id={id} />
      </>
    );
  }
  return <PropertyBindingSection session={session} id={id} />;
}

/** "Variante 3": el número sigue a las variantes que ya hay en el conjunto. */
function nextVariantValue(session: Session, setId: NodeId, label: string): string {
  const count = session.doc
    .childrenOf(setId)
    .filter((child) => session.doc.get(child)?.type === 'component').length;
  return `${label} ${count + 1}`;
}

function ComponentActions({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const doc = session.doc;
  const addOne = () => {
    if (session.gestureActive) return;
    try {
      let set = variantSetOf(doc, id);
      if (set === undefined) {
        // Un componente suelto pasa a ser la primera variante de un conjunto nuevo.
        set = session.execute(combineAsVariants, {
          ids: [id],
          name: doc.get(id)?.name || t`Componente`,
          propertyName: t`Propiedad 1`,
        });
      }
      session.execute(addVariant, { id: set, value: nextVariantValue(session, set, t`Variante`) });
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
    }
  };
  return (
    <section className="prop-section" aria-label={t`Componente`}>
      <h3 className="prop-section__title component-title">
        <Component aria-hidden="true" className="component-title__icon" />
        {t`Componente`}
      </h3>
      <div className="component-buttons">
        <UiButton
          className="export-button"
          onPress={() => run(session, createInstance, { componentId: id })}
        >
          {t`Crear una instancia`}
        </UiButton>
        <UiButton className="export-button" onPress={addOne}>
          {t`Agregar variante`}
        </UiButton>
      </div>
    </section>
  );
}

function CombineSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  return (
    <section className="prop-section" aria-label={t`Variantes`}>
      <h3 className="prop-section__title component-title">
        <LayoutGrid aria-hidden="true" className="component-title__icon" />
        {t`Variantes`}
      </h3>
      <UiButton
        className="export-button"
        onPress={() =>
          run(session, combineAsVariants, {
            ids,
            name: session.doc.get(ids[0] as NodeId)?.name || t`Componente`,
            propertyName: t`Propiedad 1`,
          })
        }
      >
        {t`Combinar como variantes`}
      </UiButton>
    </section>
  );
}

function SetSection({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const properties = [...variantProperties(session.doc, id)];
  return (
    <section className="prop-section" aria-label={t`Conjunto de componentes`}>
      <h3 className="prop-section__title component-title">
        <LayoutGrid aria-hidden="true" className="component-title__icon" />
        {t`Conjunto de componentes`}
      </h3>
      <dl className="variant-list">
        {properties.map(([name, values]) => (
          <div key={name} className="variant-list__row">
            <dt className="variant-list__name">{name}</dt>
            <dd className="variant-list__values">{values.join(', ')}</dd>
          </div>
        ))}
      </dl>
      <UiButton
        className="export-button"
        onPress={() =>
          run(session, addVariant, { id, value: nextVariantValue(session, id, t`Variante`) })
        }
      >
        {t`Agregar variante`}
      </UiButton>
    </section>
  );
}

function InstanceSection({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const doc = session.doc;
  const node = doc.get(id);
  if (node?.type !== 'instance') return null;
  const componentId = node.componentId;

  const main = doc.get(componentId);
  const components = componentOptions(session, t`Componente`);
  const overridden = [id, ...doc.descendants(id)].some((part) => {
    const props = doc.get(part) as { overrides?: string[] } | undefined;
    return (props?.overrides?.length ?? 0) > 0;
  });
  const set = variantSetOf(doc, componentId);
  const current = parseVariantName(main?.name ?? '');
  const variants = set === undefined ? [] : [...variantProperties(doc, set)];

  return (
    <section className="prop-section" aria-label={t`Instancia`}>
      <h3 className="prop-section__title component-title">
        <Diamond aria-hidden="true" className="component-title__icon" />
        {t`Instancia`}
      </h3>
      {main?.type === 'component' ? (
        <Select
          label={t`Componente principal`}
          options={components}
          value={componentId}
          onChange={(next) => {
            if (next !== componentId) run(session, swapInstance, { ids: [id], componentId: next });
          }}
        />
      ) : (
        <p className="prop-section__note">{t`El componente principal ya no existe.`}</p>
      )}
      <InstancePropertyControls
        session={session}
        id={id}
        variants={variants.map(([name, values]) => ({
          name,
          values,
          current: current[name] ?? values[0] ?? '',
        }))}
      />
      <div className="component-actions">
        {main?.type === 'component' ? (
          <Button
            className="link-button"
            onPress={() => {
              const page = doc.pageOf(componentId);
              if (page !== undefined && page !== session.currentPage) session.setCurrentPage(page);
              session.select([componentId]);
            }}
          >
            {t`Ir al componente principal`}
          </Button>
        ) : null}
        <Button
          className="link-button"
          isDisabled={!overridden}
          onPress={() => run(session, resetInstance, { ids: [id] })}
        >
          {t`Restablecer los cambios`}
        </Button>
        <Button className="link-button" onPress={() => run(session, detachInstance, { ids: [id] })}>
          {t`Desacoplar`}
        </Button>
      </div>
    </section>
  );
}

interface CodeBindings {
  package: string;
  export: string;
  props?: Record<string, string>;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Al cambiar de capa o lo guardado, la sección se vuelve a montar y el borrador empieza de cero. */
function bindingsKey(session: Session, id: NodeId): string {
  const bindings = (session.doc.get(id) as { codeBindings?: CodeBindings } | undefined)
    ?.codeBindings;
  return `${id}:${bindings?.package ?? ''}:${bindings?.export ?? ''}`;
}

/**
 * Componente de código (H23, formato 1.9): de qué paquete se importa y con qué nombre. Al
 * exportar a React, las instancias van como ese componente. Vacíos los dos, se quita.
 */
function CodeBindingsSection({ session, id }: { session: Session; id: NodeId }) {
  const { t } = useLingui();
  const node = session.doc.get(id) as { codeBindings?: CodeBindings } | undefined;
  const bindings = node?.codeBindings;
  // Borrador: el formato pide paquete y nombre juntos, así que hasta tener los dos no se guarda.
  const [draft, setDraft] = useState<Partial<CodeBindings>>({});
  const shown = { package: '', export: '', ...bindings, ...draft };
  const save = (changes: Partial<CodeBindings>) => {
    const next = { ...shown, ...changes };
    setDraft((current) => ({ ...current, ...changes }));
    const pkg = next.package.trim();
    const name = next.export.trim();
    if (!pkg && !name) {
      run(session, updateNodes, { ids: [id], props: { codeBindings: undefined } });
      return;
    }
    // Hasta tener los dos (y un nombre válido) no se guarda: el formato los pide juntos.
    if (!pkg || !IDENTIFIER.test(name)) return;
    run(session, updateNodes, {
      ids: [id],
      props: { codeBindings: { ...next, package: pkg, export: name } },
    });
  };
  return (
    <section className="prop-section" aria-label={t`Código`}>
      <h3 className="prop-section__title component-title">
        <CodeXml aria-hidden="true" className="component-title__icon" />
        {t`Código`}
      </h3>
      <div className="code-bindings">
        <CommitTextField
          label={t`Paquete del componente de código`}
          caption={t`Paquete`}
          value={shown.package}
          onCommit={(value) => save({ package: value })}
        />
        <CommitTextField
          label={t`Nombre del componente de código`}
          caption={t`Export`}
          value={shown.export}
          onCommit={(value) => save({ export: value })}
        />
      </div>
    </section>
  );
}
