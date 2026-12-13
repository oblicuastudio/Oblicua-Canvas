/**
 * Cómo se le muestra el documento a un agente: líneas cortas y legibles para el árbol y las
 * búsquedas (gastan pocos tokens) y JSON del formato para el detalle de un nodo.
 */
import type {
  Color,
  OblicuaFile,
  PageNode,
  Paint,
  SceneNode,
  Variable,
  VariableValue,
} from '@oblicua-canvas/format';

type Page = OblicuaFile['document']['children'][number];

/** Un nodo con dónde está: su página y su cadena de padres. */
export interface Located {
  readonly node: SceneNode;
  readonly page: Page;
  /** De la raíz de la página hacia abajo, sin incluir al nodo. */
  readonly ancestors: readonly SceneNode[];
}

/** Índice de los nodos de un documento por id. */
export class DocumentIndex {
  readonly file: OblicuaFile;
  private readonly byId = new Map<string, Located>();

  constructor(file: OblicuaFile) {
    this.file = file;
    for (const page of file.document.children) {
      const walk = (nodes: readonly SceneNode[], ancestors: readonly SceneNode[]) => {
        for (const node of nodes) {
          this.byId.set(node.id, { node, page, ancestors });
          const children = childrenOf(node);
          if (children.length > 0) walk(children, [...ancestors, node]);
        }
      };
      walk(page.children, []);
    }
  }

  get pages(): readonly Page[] {
    return this.file.document.children;
  }

  get(id: string): Located | undefined {
    return this.byId.get(id);
  }

  page(id: string): Page | undefined {
    return this.pages.find((page) => page.id === id);
  }

  /** Todos los nodos, en orden de documento (de abajo hacia arriba en cada contenedor). */
  all(): IterableIterator<Located> {
    return this.byId.values();
  }

  /** Cuántos nodos hay debajo (sin contarlo). */
  countBelow(nodes: readonly SceneNode[]): number {
    let total = 0;
    for (const node of nodes) total += 1 + this.countBelow(childrenOf(node));
    return total;
  }
}

export function childrenOf(node: SceneNode | PageNode): readonly SceneNode[] {
  return 'children' in node && Array.isArray(node.children) ? node.children : [];
}

const round = (value: number) => Math.round(value * 100) / 100;

/** `#RRGGBB` (o `#RRGGBBAA` con transparencia). */
export function hex(color: Color): string {
  const part = (value: number) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  const alpha = color.a ?? 1;
  return `#${part(color.r)}${part(color.g)}${part(color.b)}${alpha < 1 ? part(alpha) : ''}`;
}

/** Una pintura en pocas palabras: `#FF0000`, `degradado lineal`, `imagen`. */
export function paintSummary(paint: Paint): string {
  const hidden = paint.visible === false ? ' (oculta)' : '';
  switch (paint.type) {
    case 'solid':
      return `${hex(paint.color)}${paint.opacity !== undefined && paint.opacity < 1 ? ` ${Math.round(paint.opacity * 100)} %` : ''}${hidden}`;
    case 'image':
      return `imagen${hidden}`;
    default:
      return `${paint.type} (${paint.stops.map((stop) => hex(stop.color)).join(' → ')})${hidden}`;
  }
}

/** Posición relativa al padre (la traslación de la matriz). */
function position(node: SceneNode): { x: number; y: number } {
  return { x: round(node.transform[4]), y: round(node.transform[5]) };
}

function rotation(node: SceneNode): number {
  const [a, b] = node.transform;
  return round((Math.atan2(b, a) * 180) / Math.PI);
}

function sizeOf(node: SceneNode): { width: number; height: number } | undefined {
  return 'size' in node ? node.size : undefined;
}

const clip = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** El texto de un nodo de texto, o el de la nota o forma que lo contiene. */
export function textOf(node: SceneNode): string | undefined {
  if (node.type === 'text') return node.characters;
  if (node.type === 'sticky' || node.type === 'shapeWithText' || node.type === 'connector') {
    const text = childrenOf(node).find((child) => child.type === 'text');
    return text?.type === 'text' ? text.characters : undefined;
  }
  return undefined;
}

/**
 * Una línea por nodo: `frame "Inicio" [id] 375×812 en (0, 0)`, con lo que más ayuda a ubicarlo
 * (texto, color, componente, si está oculto).
 */
export function nodeLine(node: SceneNode, index?: DocumentIndex): string {
  const parts = [`${node.type} "${node.name}" [${node.id}]`];
  const size = sizeOf(node);
  if (size) parts.push(`${round(size.width)}×${round(size.height)}`);
  const { x, y } = position(node);
  parts.push(`en (${x}, ${y})`);
  const angle = rotation(node);
  if (angle !== 0) parts.push(`girado ${angle}°`);
  const text = textOf(node);
  if (text !== undefined && text.length > 0) parts.push(`texto: "${clip(text, 80)}"`);
  if (node.type === 'instance') {
    const main = index?.get(node.componentId)?.node;
    parts.push(`instancia de "${main?.name ?? node.componentId}"`);
  }
  if (node.type === 'sticky') parts.push(`nota ${node.color}`);
  if (node.type === 'shapeWithText') parts.push(`forma ${node.shape}`);
  if ('fills' in node && node.type !== 'text' && node.fills.length > 0) {
    parts.push(`relleno ${node.fills.map(paintSummary).join(', ')}`);
  }
  if (node.type === 'frame' || node.type === 'component' || node.type === 'instance') {
    if (node.layout) parts.push(`auto-layout ${node.layout.mode}`);
  }
  if (!node.visible) parts.push('oculto');
  if (node.locked) parts.push('bloqueado');
  return parts.join(' · ');
}

/** Valor de una variable para leer: color en hex, alias por nombre. */
export function variableValue(value: VariableValue, variables: readonly Variable[]): string {
  if (typeof value === 'object' && value !== null) {
    if ('alias' in value) {
      const target = variables.find((variable) => variable.id === value.alias);
      return `→ ${target?.name ?? value.alias}`;
    }
    return hex(value);
  }
  return JSON.stringify(value);
}

/**
 * El JSON de un nodo para el agente: sus propiedades del formato, con los hijos resumidos
 * (id, tipo y nombre) y los datos grandes (redes de vectores) abreviados.
 */
export function nodeDetail(located: Located): Record<string, unknown> {
  const { node, page, ancestors } = located;
  const detail: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'children') {
      detail.children = childrenOf(node).map((child) => ({
        id: child.id,
        type: child.type,
        name: child.name,
      }));
    } else {
      detail[key] = abbreviate(value);
    }
  }
  detail.page = { id: page.id, name: page.name };
  const parent = ancestors.at(-1);
  detail.parent = parent ? { id: parent.id, type: parent.type, name: parent.name } : null;
  return detail;
}

const MAX_ARRAY = 64;

function abbreviate(value: unknown): unknown {
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY) return `[${value.length} elementos]`;
    return value.map(abbreviate);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, abbreviate(inner)]),
    );
  }
  if (typeof value === 'string' && value.length > 4000) return `${value.slice(0, 4000)}…`;
  return value;
}

/** Ruta legible: `Página 1 / Inicio / Encabezado`. */
export function pathOf(located: Located): string {
  return [located.page.name, ...located.ancestors.map((ancestor) => ancestor.name)].join(' / ');
}
