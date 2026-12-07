import { useLingui } from '@lingui/react/macro';
import {
  type Command,
  createInstance,
  detachInstance,
  ModelError,
  type NodeId,
  resetInstance,
  type Session,
  swapInstance,
} from '@oblik/core';
import { Select, Button as UiButton } from '@oblik/ui';
import { Component, Diamond } from 'lucide-react';
import { Button } from 'react-aria-components';

function run<A>(session: Session, command: Command<A, unknown>, args: A): void {
  if (session.gestureActive) return;
  try {
    session.execute(command, args);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
  }
}

/**
 * Componente o instancia elegidos (como el panel de Figma): del componente, crear una
 * instancia; de una instancia, su componente (ir a él o intercambiarlo), restablecer los
 * cambios y desacoplarla.
 */
export function ComponentSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const doc = session.doc;
  if (ids.length !== 1) return null;
  const id = ids[0] as NodeId;
  const node = doc.get(id);
  if (node?.type === 'component') {
    return (
      <section className="prop-section" aria-label={t`Componente`}>
        <h3 className="prop-section__title component-title">
          <Component aria-hidden="true" className="component-title__icon" />
          {t`Componente`}
        </h3>
        <UiButton
          className="export-button"
          onPress={() => run(session, createInstance, { componentId: id })}
        >
          {t`Crear una instancia`}
        </UiButton>
      </section>
    );
  }
  if (node?.type !== 'instance' || ('componentRef' in node && node.componentRef)) return null;

  const main = doc.get(node.componentId);
  const components = [...doc.ids()]
    .filter((other) => doc.get(other)?.type === 'component')
    .map((other) => ({ id: other, label: doc.get(other)?.name || t`Componente` }));
  const overridden = [id, ...doc.descendants(id)].some((part) => {
    const props = doc.get(part) as { overrides?: string[] } | undefined;
    return (props?.overrides?.length ?? 0) > 0;
  });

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
          value={node.componentId}
          onChange={(componentId) => {
            if (componentId !== node.componentId) {
              run(session, swapInstance, { ids: [id], componentId });
            }
          }}
        />
      ) : (
        <p className="prop-section__note">{t`El componente principal ya no existe.`}</p>
      )}
      <div className="component-actions">
        {main?.type === 'component' ? (
          <Button
            className="link-button"
            onPress={() => {
              const page = doc.pageOf(node.componentId);
              if (page !== undefined && page !== session.currentPage) session.setCurrentPage(page);
              session.select([node.componentId]);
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
