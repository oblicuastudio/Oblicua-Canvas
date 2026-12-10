import { createId } from '@oblicua-canvas/core';
import {
  type AnyNode,
  FORMAT_VERSION,
  isContainerType,
  isNodeType,
  type OblicuaFile,
} from '@oblicua-canvas/format';
import type { LoroDoc, LoroMap, LoroTree, LoroTreeNode } from 'loro-crdt';
import { readComments, writeComments } from './comments';
import { removeAllDuplicates } from './duplicates';
import { readProps, writeProp } from './keyed';

/**
 * Representación del documento en Loro (docs/arquitectura.md §4.3, ADR 0005):
 * - Árbol movible `nodes`: un nodo de Loro por cada nodo de Oblicua Canvas, en orden de pintado.
 * - El mapa de datos de cada nodo guarda sus propiedades, una clave por propiedad
 *   (último escritor gana por propiedad), incluidos `id` y `type`. Las variables, los estilos y
 *   las propiedades de componente son mapas por id, con el último escritor ganando por elemento
 *   y por campo (ADR 0046, ver `keyed.ts`).
 * - Mapa `file`: datos del archivo (`formatVersion`, `generator`).
 * - Mapa `comments`: hilos de comentarios (H21, ver `comments.ts`).
 */
export const TREE_NAME = 'nodes';
export const FILE_MAP = 'file';

/** Separación aleatoria de los índices fraccionarios: reduce choques al insertar a la vez. */
const FRACTIONAL_JITTER = 8;

export function nodesTree(doc: LoroDoc): LoroTree {
  const tree = doc.getTree(TREE_NAME);
  tree.enableFractionalIndex(FRACTIONAL_JITTER);
  return tree;
}

function fileMap(doc: LoroDoc): LoroMap {
  return doc.getMap(FILE_MAP);
}

/** Hijos vivos de un nodo de Loro, en orden. */
export function aliveChildren(node: LoroTreeNode): LoroTreeNode[] {
  return (node.children() ?? []).filter((child) => !child.isDeleted());
}

export function nodeType(node: LoroTreeNode): string | undefined {
  const type = node.data.get('type');
  return typeof type === 'string' ? type : undefined;
}

/** Raíz del documento: el primer nodo raíz vivo de tipo `document`. */
export function documentRoot(doc: LoroDoc): LoroTreeNode | undefined {
  return nodesTree(doc)
    .roots()
    .find((root) => !root.isDeleted() && nodeType(root) === 'document');
}

/** Escribe un archivo completo en un documento Loro vacío, en un solo cambio. */
export function writeFile(doc: LoroDoc, file: OblicuaFile): void {
  if (documentRoot(doc)) throw new Error('El documento Loro ya tiene contenido');
  const tree = nodesTree(doc);
  const write = (node: AnyNode, parent: LoroTreeNode | undefined): void => {
    const target = parent ? parent.createNode() : tree.createNode();
    const { children, ...props } = node as AnyNode & { children?: AnyNode[] };
    for (const [key, value] of Object.entries(props)) writeProp(target.data, key, value);
    for (const child of children ?? []) write(child, target);
  };
  write(file.document, undefined);
  const meta = fileMap(doc);
  meta.set('formatVersion', file.formatVersion);
  if (file.generator) meta.set('generator', file.generator);
  if (file.comments) writeComments(doc, file.comments);
  doc.commit({ origin: 'oblicua-canvas:crear' });
}

/**
 * Lee el documento de Loro como un archivo del formato, sin validar (para eso, `parseOblicua`).
 * Devuelve `undefined` si no hay raíz de documento.
 */
export function readFile(doc: LoroDoc): Record<string, unknown> | undefined {
  const root = documentRoot(doc);
  if (!root) return undefined;
  const read = (node: LoroTreeNode): Record<string, unknown> => {
    const props = readProps(node.data);
    const type = props.type;
    if (isNodeType(type) && isContainerType(type)) {
      return { ...props, children: aliveChildren(node).map(read) };
    }
    return props;
  };
  const meta = fileMap(doc).toJSON() as Record<string, unknown>;
  const comments = readComments(doc);
  return {
    formatVersion: typeof meta.formatVersion === 'string' ? meta.formatVersion : FORMAT_VERSION,
    ...(typeof meta.generator === 'string' ? { generator: meta.generator } : {}),
    document: read(root),
    ...(comments.length > 0 ? { comments } : {}),
  };
}

/**
 * Repara reglas que solo la concurrencia puede romper: ids repetidos (queda la primera
 * copia), grupos vacíos (se eliminan) y un documento sin páginas (se crea una).
 * Devuelve `true` si cambió algo.
 */
export function repairDocument(doc: LoroDoc): boolean {
  const root = documentRoot(doc);
  if (!root) return false;
  const tree = nodesTree(doc);
  let changed = removeAllDuplicates(tree, root) > 0;

  const removeEmptyGroups = (node: LoroTreeNode): boolean => {
    for (const child of aliveChildren(node)) removeEmptyGroups(child);
    const type = nodeType(node);
    if ((type === 'group' || type === 'boolean') && aliveChildren(node).length === 0) {
      tree.delete(node.id);
      changed = true;
      return true;
    }
    return false;
  };
  for (const page of aliveChildren(root)) removeEmptyGroups(page);

  if (aliveChildren(root).length === 0) {
    const page = root.createNode();
    page.data.set('id', createId());
    page.data.set('type', 'page');
    page.data.set('name', '');
    changed = true;
  }
  if (changed) doc.commit({ origin: 'oblicua-canvas:reparar' });
  return changed;
}
