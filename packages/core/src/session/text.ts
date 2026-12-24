import type { NodePropsOf, Size } from '@oblicua-canvas/format';
import type { NodeId } from '../model/patch';
import type { Transaction } from '../model/transaction';

/**
 * Puerto de medición de texto. `core` no tiene motor de texto: lo implementa el renderer
 * (SkParagraph). La sesión lo usa para guardar en el documento el tamaño de los textos
 * automáticos, en el mismo paso del historial que el cambio que lo provoca (así el archivo
 * se lee sin motor de texto: principio 3 de la arquitectura, ADR 0023).
 */
export interface TextMeasurer {
  /**
   * Tamaño del texto según su modo: en "ancho automático", lo que ocupa; en "alto
   * automático", su ancho y el alto para ese ancho.
   */
  measure(node: NodePropsOf<'text'>): Size;
}

/** Propiedades de un texto que cambian lo que ocupa. */
const MEASURED_KEYS = new Set(['characters', 'style', 'styleRuns', 'autoResize']);

/** Menor diferencia de tamaño que vale la pena guardar. */
const EPSILON = 1e-3;

/**
 * Vuelve a medir los textos automáticos que tocó la transacción (creados, o con su
 * contenido, estilo o modo cambiado; en "alto automático", también su ancho) y guarda su
 * tamaño. Solo se mide lo que se editó: los demás textos conservan su tamaño guardado.
 */
export function fitTexts(tx: Transaction, measurer: TextMeasurer, from = 0): void {
  const doc = tx.doc;
  const touched = new Set<NodeId>();
  for (const patch of tx.patches.slice(from)) {
    if (patch.op === 'create' && patch.node.type === 'text') touched.add(patch.node.id);
    if (patch.op !== 'set') continue;
    if (MEASURED_KEYS.has(patch.key)) touched.add(patch.id);
    else if (patch.key === 'size') {
      const node = doc.get(patch.id);
      if (node?.type === 'text' && node.autoResize === 'height') touched.add(patch.id);
    }
  }
  fitTextIds(tx, measurer, touched);
}

/** Vuelve a medir todos los textos automáticos del documento (al abrirlo). */
export function fitAllTexts(
  tx: Transaction,
  measurer: TextMeasurer,
  include: (node: NodePropsOf<'text'>) => boolean = () => true,
): void {
  const doc = tx.doc;
  const ids: NodeId[] = [];
  for (const page of doc.pages()) {
    for (const id of doc.descendants(page)) {
      const node = doc.get(id);
      if (node?.type === 'text' && include(node)) ids.push(id);
    }
  }
  fitTextIds(tx, measurer, ids);
}

function fitTextIds(tx: Transaction, measurer: TextMeasurer, ids: Iterable<NodeId>): void {
  const doc = tx.doc;
  for (const id of ids) {
    const node = doc.get(id);
    if (node?.type !== 'text' || node.autoResize === 'none') continue;
    const size = measurer.measure(node);
    const width = node.autoResize === 'height' ? node.size.width : size.width;
    if (
      Math.abs(width - node.size.width) > EPSILON ||
      Math.abs(size.height - node.size.height) > EPSILON
    ) {
      tx.set(id, 'size', { width, height: size.height });
    }
  }
}
