export type ModelErrorCode =
  | 'not-found'
  | 'duplicate-id'
  | 'invalid-parent'
  | 'cycle'
  | 'invalid-index'
  | 'invalid-property'
  | 'root'
  | 'last-page'
  | 'invalid-operation'
  | 'gesture-active';

/** Error del modelo: la operación violaría una regla del documento. No deja cambios a medias. */
export class ModelError extends Error {
  override readonly name = 'ModelError';
  readonly code: ModelErrorCode;

  constructor(code: ModelErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
