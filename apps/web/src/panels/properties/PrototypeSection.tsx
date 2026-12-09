import { useLingui } from '@lingui/react/macro';
import { type NodeId, type Session, updateNodes } from '@oblicua-canvas/core';
import type { Interaction, InteractionAction, Transition } from '@oblicua-canvas/format';
import { Select, Button as UiButton } from '@oblicua-canvas/ui';
import { Minus, Plus } from 'lucide-react';
import { Button } from 'react-aria-components';
import { CommitTextField } from './CommitTextField';
import { runCommand } from './run-command';

const DEFAULT_TRANSITION: Transition = {
  type: 'instant',
  direction: 'left',
  duration: 300,
  easing: 'ease-out',
};

const DURATIONS = [150, 300, 500, 800] as const;

/** Marcos de primer nivel de la página (los destinos posibles, como en Figma). */
export function topLevelFrames(session: Session, page: NodeId): { id: NodeId; name: string }[] {
  return session.doc
    .childrenOf(page)
    .map((id) => session.doc.require(id))
    .filter((node) => node.type === 'frame' || node.type === 'component')
    .map((node) => ({ id: node.id, name: node.name }));
}

/**
 * Prototipo (H25, como la pestaña Prototype de Figma): las interacciones de la capa (al hacer
 * clic, al pasar el puntero o después de una espera: ir a un marco con una transición, volver
 * o abrir un enlace) y, en un marco de primer nivel, si el prototipo empieza ahí.
 */
export function PrototypeSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const id = ids[0];
  if (ids.length !== 1 || id === undefined || !session.doc.has(id)) return null;
  const doc = session.doc;
  const node = doc.require(id) as { type: string; interactions?: Interaction[] };
  if (node.type === 'page' || node.type === 'document') return null;
  const page = doc.pageOf(id);
  if (page === undefined) return null;
  // El marco de primer nivel que contiene a la capa no es un destino.
  let top: NodeId | undefined = id;
  while (top !== undefined && doc.parentOf(top) !== page) top = doc.parentOf(top);
  const frames = topLevelFrames(session, page).filter((frame) => frame.id !== top);
  const interactions = node.interactions ?? [];
  const set = (next: Interaction[]) =>
    runCommand(session, updateNodes, {
      ids: [id],
      props: { interactions: next.length > 0 ? next : undefined },
    });
  const replace = (index: number, next: Interaction) =>
    set(interactions.map((item, i) => (i === index ? next : item)));
  const isTopFrame =
    doc.parentOf(id) === page && (node.type === 'frame' || node.type === 'component');
  const start = (doc.require(page) as { prototypeStart?: string }).prototypeStart;

  const actionFor = (kind: string, current: InteractionAction): InteractionAction => {
    if (kind === 'back') return { type: 'back' };
    if (kind === 'open-url') return { type: 'open-url', url: 'https://example.com' };
    return {
      type: 'navigate',
      destination: current.type === 'navigate' ? current.destination : (frames[0]?.id ?? id),
      transition: current.type === 'navigate' ? current.transition : DEFAULT_TRANSITION,
    };
  };

  return (
    <section className="prop-section" aria-label={t`Prototipo`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Prototipo`}</h3>
        <Button
          className="icon-button"
          aria-label={t`Agregar una interacción`}
          isDisabled={frames.length === 0}
          onPress={() => {
            const destination = frames[0];
            if (!destination) return;
            set([
              ...interactions,
              {
                trigger: 'click',
                delay: 800,
                action: {
                  type: 'navigate',
                  destination: destination.id,
                  transition: DEFAULT_TRANSITION,
                },
              },
            ]);
          }}
        >
          <Plus aria-hidden="true" />
        </Button>
      </header>
      {isTopFrame ? (
        <UiButton
          className="export-button"
          isDisabled={start === id}
          onPress={() =>
            runCommand(session, updateNodes, { ids: [page], props: { prototypeStart: id } })
          }
        >
          {start === id ? t`El prototipo empieza aquí` : t`Empezar el prototipo aquí`}
        </UiButton>
      ) : null}
      {frames.length === 0 && interactions.length === 0 ? (
        <p className="prop-section__note">{t`Agrega otro marco a la página para enlazarlo.`}</p>
      ) : null}
      {interactions.map((interaction, index) => {
        const action = interaction.action;
        const number = index + 1;
        return (
          <fieldset
            // biome-ignore lint/suspicious/noArrayIndexKey: las interacciones no tienen id propio.
            key={index}
            className="interaction"
            aria-label={t`Interacción ${number}`}
          >
            <div className="interaction__row">
              <Select
                label={t`Disparador de la interacción ${number}`}
                hideLabel
                options={[
                  { id: 'click', label: t`Al hacer clic` },
                  { id: 'hover', label: t`Al pasar el puntero` },
                  { id: 'after-delay', label: t`Después de una espera` },
                ]}
                value={interaction.trigger}
                onChange={(trigger) => replace(index, { ...interaction, trigger })}
              />
              <Button
                className="icon-button"
                aria-label={t`Quitar la interacción ${number}`}
                onPress={() => set(interactions.filter((_, i) => i !== index))}
              >
                <Minus aria-hidden="true" />
              </Button>
            </div>
            <Select
              label={t`Acción de la interacción ${number}`}
              hideLabel
              options={[
                { id: 'navigate', label: t`Ir a` },
                { id: 'back', label: t`Volver` },
                { id: 'open-url', label: t`Abrir un enlace` },
              ]}
              value={action.type}
              onChange={(kind) =>
                replace(index, { ...interaction, action: actionFor(kind, action) })
              }
            />
            {action.type === 'navigate' ? (
              <>
                <Select
                  label={t`Destino de la interacción ${number}`}
                  hideLabel
                  options={frames.map((frame) => ({ id: frame.id, label: frame.name || frame.id }))}
                  value={action.destination}
                  onChange={(destination) =>
                    replace(index, { ...interaction, action: { ...action, destination } })
                  }
                />
                <div className="interaction__row">
                  <Select
                    label={t`Transición de la interacción ${number}`}
                    hideLabel
                    options={[
                      { id: 'instant', label: t`Instantánea` },
                      { id: 'dissolve', label: t`Disolver` },
                      { id: 'slide-in', label: t`Deslizar` },
                      { id: 'push', label: t`Empujar` },
                    ]}
                    value={action.transition.type}
                    onChange={(type) =>
                      replace(index, {
                        ...interaction,
                        action: { ...action, transition: { ...action.transition, type } },
                      })
                    }
                  />
                  {action.transition.type === 'instant' ? null : (
                    <Select
                      label={t`Duración de la interacción ${number}`}
                      hideLabel
                      options={DURATIONS.map((ms) => ({ id: String(ms), label: `${ms} ms` }))}
                      value={String(
                        DURATIONS.includes(action.transition.duration as never)
                          ? action.transition.duration
                          : 300,
                      )}
                      onChange={(ms) =>
                        replace(index, {
                          ...interaction,
                          action: {
                            ...action,
                            transition: { ...action.transition, duration: Number(ms) },
                          },
                        })
                      }
                    />
                  )}
                </div>
              </>
            ) : null}
            {action.type === 'open-url' ? (
              <CommitTextField
                label={t`Enlace de la interacción ${number}`}
                value={action.url}
                onCommit={(url) => {
                  if (URL.canParse(url))
                    replace(index, { ...interaction, action: { type: 'open-url', url } });
                }}
              />
            ) : null}
          </fieldset>
        );
      })}
    </section>
  );
}
