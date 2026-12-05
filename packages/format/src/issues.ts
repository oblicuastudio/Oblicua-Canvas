/** Problemas encontrados al leer un archivo. Los códigos son estables; los mensajes, en español. */
export type IssueCode =
  | 'invalid-json'
  | 'invalid-version'
  | 'unsupported-version'
  | 'newer-version'
  | 'migration-failed'
  | 'invalid-structure'
  | 'duplicate-id'
  | 'invalid-reference';

export type IssuePath = readonly (string | number)[];

export interface Issue {
  code: IssueCode;
  path: IssuePath;
  message: string;
}

/** `['document', 'children', 0, 'fills']` → `document.children[0].fills` */
export function formatPath(path: IssuePath): string {
  return path
    .map((part, i) => (typeof part === 'number' ? `[${part}]` : i === 0 ? part : `.${part}`))
    .join('');
}
