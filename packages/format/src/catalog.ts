import { z } from 'zod';
import {
  BooleanNode,
  ComponentNode,
  ComponentSetNode,
  ConnectorNode,
  DocumentNode,
  EllipseNode,
  FrameNode,
  GroupNode,
  InstanceNode,
  LineNode,
  PageNode,
  PolygonNode,
  RectangleNode,
  type SceneNode,
  SectionNode,
  ShapeWithTextNode,
  StarNode,
  StickyNode,
  TextNode,
  VectorNode,
} from './schema/nodes';

export type AnyNode = DocumentNode | PageNode | SceneNode;
export type NodeType = AnyNode['type'];
export type SceneNodeType = SceneNode['type'];
export type NodeOfType<T extends NodeType> = Extract<AnyNode, { type: T }>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Un nodo sin su lista de hijos: así lo guarda el modelo en memoria. */
export type NodeProps = DistributiveOmit<AnyNode, 'children'>;
export type NodePropsOf<T extends NodeType> = Omit<NodeOfType<T>, 'children'>;

/** Claves que se pueden modificar de un tipo de nodo (todas menos id, tipo e hijos). */
export type EditableKey<T extends NodeType> = Exclude<keyof NodePropsOf<T>, 'id' | 'type'>;

export const SCENE_NODE_TYPES: readonly SceneNodeType[] = [
  'section',
  'sticky',
  'shapeWithText',
  'connector',
  'frame',
  'component',
  'componentSet',
  'instance',
  'group',
  'boolean',
  'rectangle',
  'ellipse',
  'polygon',
  'star',
  'line',
  'vector',
  'text',
];

export const NODE_TYPES: readonly NodeType[] = ['document', 'page', ...SCENE_NODE_TYPES];

/** Lo que va dentro de un marco o un grupo: todo menos las secciones (como en Figma). */
const INNER_TYPES = SCENE_NODE_TYPES.filter((type) => type !== 'section');

/** Qué tipos de hijo acepta cada tipo de nodo. */
export const CHILD_TYPES: Readonly<Record<NodeType, readonly NodeType[]>> = {
  document: ['page'],
  page: SCENE_NODE_TYPES,
  section: SCENE_NODE_TYPES,
  sticky: ['text'],
  shapeWithText: ['text'],
  connector: ['text'],
  frame: INNER_TYPES,
  component: INNER_TYPES,
  componentSet: INNER_TYPES,
  instance: INNER_TYPES,
  group: INNER_TYPES,
  boolean: INNER_TYPES,
  rectangle: [],
  ellipse: [],
  polygon: [],
  star: [],
  line: [],
  vector: [],
  text: [],
};

export function isNodeType(value: unknown): value is NodeType {
  return typeof value === 'string' && (NODE_TYPES as readonly string[]).includes(value);
}

export function isContainerType(type: NodeType): boolean {
  return CHILD_TYPES[type].length > 0;
}

/**
 * Contenedores sin forma ni tamaño propios (grupos y operaciones booleanas): su caja es la de
 * sus hijos, al escalarlos se escalan sus hijos y nunca quedan vacíos.
 */
/** Marcos, componentes e instancias: contenedores con forma propia que pueden recortar. */
export function isFrameLike(
  type: NodeType,
): type is 'frame' | 'component' | 'componentSet' | 'instance' {
  return type === 'frame' || type === 'component' || type === 'componentSet' || type === 'instance';
}

export function isGroupLike(type: NodeType): type is 'group' | 'boolean' {
  return type === 'group' || type === 'boolean';
}

export function canContain(parent: NodeType, child: NodeType): boolean {
  return CHILD_TYPES[parent].includes(child);
}

/** Esquemas de las propiedades de cada tipo, sin la lista de hijos. */
const PROPS_SCHEMAS = {
  document: DocumentNode.omit({ children: true }),
  page: PageNode.omit({ children: true }),
  section: SectionNode.omit({ children: true }),
  sticky: StickyNode.omit({ children: true }),
  shapeWithText: ShapeWithTextNode.omit({ children: true }),
  connector: ConnectorNode.omit({ children: true }),
  frame: FrameNode.omit({ children: true }),
  component: ComponentNode.omit({ children: true }),
  componentSet: ComponentSetNode.omit({ children: true }),
  instance: InstanceNode.omit({ children: true }),
  group: GroupNode.omit({ children: true }),
  boolean: BooleanNode.omit({ children: true }),
  rectangle: RectangleNode,
  ellipse: EllipseNode,
  polygon: PolygonNode,
  star: StarNode,
  line: LineNode,
  vector: VectorNode,
  text: TextNode,
} as const satisfies Record<NodeType, z.ZodObject>;

/** Lo que hace falta para crear un nodo de un tipo: lo que tiene valor por defecto es opcional. */
export type NodeInputOf<T extends NodeType> = Omit<z.input<(typeof PROPS_SCHEMAS)[T]>, 'type'>;

const spanish = z.locales.es();

/**
 * Valida y completa con valores por defecto las propiedades de un nodo.
 * Lanza `z.ZodError` (con mensajes en español) si no son válidas.
 */
export function parseNodeProps<T extends NodeType>(type: T, input: NodeInputOf<T>): NodePropsOf<T> {
  const schema: z.ZodObject = PROPS_SCHEMAS[type];
  return schema.parse({ ...input, type }, { error: spanish.localeError }) as NodePropsOf<T>;
}

/** Esquema de una propiedad editable, o `undefined` si el tipo no la tiene. */
export function propertySchema(type: NodeType, key: string): z.ZodType | undefined {
  if (key === 'id' || key === 'type' || key === 'children') return undefined;
  const shape: Record<string, z.ZodType> = PROPS_SCHEMAS[type].shape;
  return Object.hasOwn(shape, key) ? shape[key] : undefined;
}

/** Valida el valor de una propiedad. Lanza `z.ZodError` si no es válido. */
export function parsePropertyValue(type: NodeType, key: string, value: unknown): unknown {
  const schema = propertySchema(type, key);
  if (!schema) throw new Error(`Los nodos de tipo "${type}" no tienen la propiedad "${key}"`);
  return schema.parse(value, { error: spanish.localeError });
}
