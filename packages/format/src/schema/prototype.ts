import { z } from 'zod';
import { Id, registry } from './primitives';

/**
 * Prototipado (formato 1.10, H25): interacciones de las capas, como en Figma. Un disparador
 * (clic, pasar el puntero o una espera) y una acción (ir a un marco, volver o abrir un
 * enlace), con una transición.
 */

export const Transition = z
  .object({
    type: z.enum(['instant', 'dissolve', 'slide-in', 'push']).default('instant'),
    /** Desde dónde entra el destino (`slide-in` y `push`). */
    direction: z.enum(['left', 'right', 'top', 'bottom']).default('left'),
    /** Duración en milisegundos. */
    duration: z.number().min(0).max(10_000).default(300),
    easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out']).default('ease-out'),
  })
  .register(registry, { id: 'Transition', description: 'Transición entre marcos (desde 1.10).' });

export const InteractionAction = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('navigate'),
      /** Marco de primer nivel al que se va. */
      destination: Id,
      transition: Transition.prefault({}),
    }),
    z.object({ type: z.literal('back') }),
    z.object({ type: z.literal('open-url'), url: z.url() }),
  ])
  .register(registry, { id: 'InteractionAction', description: 'Qué hace una interacción.' });

export const Interaction = z
  .object({
    trigger: z.enum(['click', 'hover', 'after-delay']).default('click'),
    /** Espera en milisegundos (`after-delay`). */
    delay: z.number().min(0).max(60_000).default(800),
    action: InteractionAction,
  })
  .register(registry, {
    id: 'Interaction',
    description: 'Interacción de prototipo de una capa (desde 1.10).',
  });

export type Transition = z.output<typeof Transition>;
export type InteractionAction = z.output<typeof InteractionAction>;
export type Interaction = z.output<typeof Interaction>;
