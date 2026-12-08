import { z } from 'zod';
import { Id, Point, registry } from './primitives';

/**
 * Comentarios (formato 1.8, H21): hilos anclados a un punto de una página o a un nodo, con sus
 * respuestas. No son parte del diseño: no se dibujan ni se exportan como imagen.
 */

export const CommentMessage = z
  .object({
    id: Id,
    /** Nombre de quien lo escribió (sin cuentas, el que eligió esa persona). */
    author: z.string().max(64),
    body: z.string().min(1).max(10_000),
    /** Fecha y hora en ISO 8601 (UTC). */
    createdAt: z.iso.datetime(),
    /** Última edición, si la hubo. */
    editedAt: z.iso.datetime().optional(),
  })
  .register(registry, {
    id: 'CommentMessage',
    description: 'Un mensaje de un hilo de comentarios.',
  });

export type CommentMessage = z.output<typeof CommentMessage>;

export const CommentThread = z
  .object({
    id: Id,
    /** Página donde está el hilo. */
    page: Id,
    /** Lugar en la página, en sus coordenadas. Con `node`, es donde estaba al crearse. */
    position: Point,
    /** Nodo al que está anclado: el hilo se mueve con él. */
    node: Id.optional(),
    /** Lugar en el espacio propio de `node` (obligatorio si hay `node`). */
    offset: Point.optional(),
    resolved: z.boolean().optional(),
    /** El primero abre el hilo; los demás son respuestas, en orden. */
    messages: z.array(CommentMessage).min(1),
  })
  .refine((thread) => thread.node === undefined || thread.offset !== undefined, {
    message: 'Un hilo anclado a un nodo necesita `offset`',
    path: ['offset'],
  })
  .register(registry, {
    id: 'CommentThread',
    description: 'Hilo de comentarios anclado a un punto de una página o a un nodo.',
  });

export type CommentThread = z.output<typeof CommentThread>;
