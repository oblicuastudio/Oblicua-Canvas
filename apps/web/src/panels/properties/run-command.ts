import { type Command, ModelError, type Session } from '@oblicua-canvas/core';

/**
 * Ejecuta un comando si no hay un gesto en curso. Los errores del modelo (un alias con ciclo,
 * un estilo que ya no existe…) se ignoran; devuelve el resultado, o `undefined` si no corrió.
 */
export function runCommand<A, R>(session: Session, command: Command<A, R>, args: A): R | undefined {
  if (session.gestureActive) return undefined;
  try {
    return session.execute(command, args);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    return undefined;
  }
}
