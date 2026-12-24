import { z } from 'zod';
import { Effect } from './effect';
import { AutoLayout, Constraints, LayoutChild, LayoutGuide } from './layout';
import { Paint } from './paint';
import {
  BlendMode,
  Color,
  Id,
  identity,
  Point,
  registry,
  Size,
  Transform,
  unit,
} from './primitives';
import { Interaction } from './prototype';
import { TextRun, TextStyle } from './text';
import { Style, Variable, VariableCollection } from './variables';
import { VectorNetwork } from './vector';

export const ExportSetting = z
  .object({
    format: z.enum(['png', 'svg', 'pdf']),
    scale: z.number().positive().default(1),
    suffix: z.string().default(''),
  })
  .register(registry, { id: 'ExportSetting', description: 'Configuración de exportación.' });

/** Datos propios de cada plugin: `{ [idDelPlugin]: { [clave]: valor } }`. */
const PluginData = z.record(z.string(), z.record(z.string(), z.string())).register(registry, {
  id: 'PluginData',
  description: 'Datos de plugins, separados por identificador de plugin.',
});

/** Radio de esquinas: uno para todas o `[arriba-izq, arriba-der, abajo-der, abajo-izq]`. */
const CornerRadius = z
  .union([
    z.number().min(0),
    z.tuple([z.number().min(0), z.number().min(0), z.number().min(0), z.number().min(0)]),
  ])
  .register(registry, {
    id: 'CornerRadius',
    description: 'Radio de esquinas: un valor, o [arriba-izq, arriba-der, abajo-der, abajo-izq].',
  });

/** Propiedades comunes a todo nodo de escena. */
const sceneBase = {
  id: Id,
  name: z.string().default(''),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  opacity: unit.default(1),
  blendMode: BlendMode.default('normal'),
  transform: Transform.default(identity),
  exportSettings: z.array(ExportSetting).default(() => []),
  /** Sombras y desenfoques, en orden de aplicación (desde 1.1). */
  effects: z.array(Effect).default(() => []),
  /**
   * Máscara (desde 1.2): el nodo no se ve y recorta a los hermanos que están encima de él,
   * dentro del mismo contenedor (como "Use as mask" de Figma).
   */
  isMask: z.boolean().default(false),
  /**
   * Cómo recorta una máscara: por la opacidad de lo que dibuja (`alpha`), por su forma sin
   * importar el relleno (`vector`) o por su luminancia (`luminance`).
   */
  maskType: z.enum(['alpha', 'vector', 'luminance']).default('alpha'),
  /**
   * Solo en las copias dentro de una instancia (desde 1.3): el id del nodo del componente
   * principal del que es copia. Vacío o ausente: no es una copia.
   */
  componentRef: z.string().optional(),
  /**
   * Propiedades cambiadas a mano en esta copia (o en la raíz de la instancia): no se
   * actualizan cuando cambia el componente principal.
   */
  overrides: z.array(z.string()).optional(),
  /**
   * Dentro de un componente (desde 1.4): qué propiedad de componente controla cada propiedad
   * de esta capa (`visible` con una booleana, `characters` con una de texto, `componentId`
   * de una instancia con una de intercambio).
   */
  propertyRefs: z
    .object({
      visible: z.string().optional(),
      characters: z.string().optional(),
      componentId: z.string().optional(),
    })
    .optional(),
  /**
   * Variables vinculadas (desde 1.5): qué variable controla cada propiedad ("fills/0" es el
   * color de la primera pintura; "opacity", "cornerRadius", "strokeWeight", "width", "height",
   * "characters", "visible"). El valor resuelto también se guarda en la propiedad.
   */
  boundVariables: z.record(z.string(), z.string()).optional(),
  /** Estilos locales aplicados (desde 1.5), por id. */
  styleIds: z
    .object({
      fill: z.string().optional(),
      stroke: z.string().optional(),
      effect: z.string().optional(),
      text: z.string().optional(),
    })
    .optional(),
  /** Modo elegido para cada colección de variables, por id (desde 1.5); lo heredan los hijos. */
  variableModes: z.record(z.string(), z.string()).optional(),
  /** Cómo se acomoda dentro de un auto-layout (desde 1.6). */
  layoutChild: LayoutChild.optional(),
  minWidth: z.number().min(0).optional(),
  maxWidth: z.number().min(0).optional(),
  minHeight: z.number().min(0).optional(),
  maxHeight: z.number().min(0).optional(),
  /** Cómo sigue al marco cuando este cambia de tamaño (desde 1.6; sin auto-layout). */
  constraints: Constraints.optional(),
  /** Interacciones de prototipo (1.10). */
  interactions: z.array(Interaction).optional(),
  pluginData: PluginData.default(() => ({})),
};

/** Propiedad de componente (desde 1.4): booleana, de texto o de intercambio de instancia. */
export const ComponentPropertyDefinition = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('boolean'), defaultValue: z.boolean().default(true) }),
    z.object({ type: z.literal('text'), defaultValue: z.string().default('') }),
    z.object({ type: z.literal('instance-swap'), defaultValue: z.string() }),
  ])
  .register(registry, {
    id: 'ComponentPropertyDefinition',
    description: 'Propiedad de componente con su tipo y su valor por defecto.',
  });

const PropertyDefinitions = z.record(z.string(), ComponentPropertyDefinition);

/**
 * Componente de código (1.9, H23): al exportar a React, las instancias de este componente van
 * como `<export>` importado de `package`, con sus propiedades como props.
 */
export const CodeBindings = z
  .object({
    /** Paquete del que se importa (`@acme/ui` o `./components/Button`). */
    package: z.string().min(1).max(200),
    /** Nombre que se importa (`Button`). */
    export: z.string().regex(/^[A-Za-z_$][\w$]*$/, 'Tiene que ser un identificador de JavaScript'),
    /** Nombre de cada prop por propiedad de componente o de variante (si no, en camelCase). */
    props: z.record(z.string(), z.string().regex(/^[A-Za-z_$][\w$]*$/)).optional(),
  })
  .register(registry, {
    id: 'CodeBindings',
    description: 'Componente de código al que corresponde un componente (desde 1.9).',
  });

/** Pinturas y trazo (los nodos con forma propia y las operaciones booleanas). */
const paints = {
  fills: z.array(Paint).default(() => []),
  strokes: z.array(Paint).default(() => []),
  strokeWeight: z.number().min(0).default(1),
  strokeAlign: z.enum(['inside', 'center', 'outside']).default('center'),
  strokeDashes: z.array(z.number().min(0)).default(() => []),
  strokeCap: z.enum(['none', 'round', 'square']).default('none'),
  strokeJoin: z.enum(['miter', 'round', 'bevel']).default('miter'),
  strokeMiterLimit: z.number().min(1).default(4),
};

/** Propiedades de los nodos con forma propia. */
const geometry = {
  size: Size,
  ...paints,
};

export const RectangleNode = z
  .object({
    type: z.literal('rectangle'),
    ...sceneBase,
    ...geometry,
    cornerRadius: CornerRadius.default(0),
  })
  .register(registry, { id: 'RectangleNode', description: 'Rectángulo.' });

export const EllipseNode = z
  .object({
    type: z.literal('ellipse'),
    ...sceneBase,
    ...geometry,
  })
  .register(registry, { id: 'EllipseNode', description: 'Elipse inscrita en su tamaño.' });

export const PolygonNode = z
  .object({
    type: z.literal('polygon'),
    ...sceneBase,
    ...geometry,
    pointCount: z.int().min(3).max(100).default(3),
    cornerRadius: z.number().min(0).default(0),
  })
  .register(registry, {
    id: 'PolygonNode',
    description: 'Polígono regular inscrito en su tamaño.',
  });

export const StarNode = z
  .object({
    type: z.literal('star'),
    ...sceneBase,
    ...geometry,
    pointCount: z.int().min(3).max(100).default(5),
    /** Radio interior relativo al exterior. */
    innerRadius: unit.default(0.382),
    cornerRadius: z.number().min(0).default(0),
  })
  .register(registry, { id: 'StarNode', description: 'Estrella inscrita en su tamaño.' });

export const LineNode = z
  .object({
    type: z.literal('line'),
    ...sceneBase,
    ...geometry,
  })
  .register(registry, {
    id: 'LineNode',
    description: 'Línea de (0, 0) a (ancho, 0) en coordenadas locales; el alto es 0.',
  });

export const VectorNode = z
  .object({
    type: z.literal('vector'),
    ...sceneBase,
    ...geometry,
    network: VectorNetwork.prefault({}),
  })
  .register(registry, { id: 'VectorNode', description: 'Vector definido por una red vectorial.' });

export const TextNode = z
  .object({
    type: z.literal('text'),
    ...sceneBase,
    ...geometry,
    characters: z.string().default(''),
    style: TextStyle.prefault({}),
    /**
     * Tramos con estilo propio, ordenados y sin superponerse. Lo que no cubren usa `style`.
     * Un lector que no los conoce dibuja todo con `style`.
     */
    styleRuns: z.array(TextRun).default(() => []),
    autoResize: z.enum(['none', 'height', 'width-and-height']).default('width-and-height'),
  })
  .register(registry, { id: 'TextNode', description: 'Texto.' });

// Los contenedores son recursivos (un marco contiene nodos que pueden ser marcos).
// TypeScript no infiere esa recursión mutua, así que sus tipos se declaran a mano
// y la unión de nodos de escena se resuelve en diferido con z.lazy.
const FrameProps = z.object({
  type: z.literal('frame'),
  ...sceneBase,
  ...geometry,
  cornerRadius: CornerRadius.default(0),
  clipsContent: z.boolean().default(true),
  /** Auto-layout (desde 1.6); sin él, los hijos se ubican libres. */
  layout: AutoLayout.optional(),
  /** Guías de columnas, filas y cuadrícula (desde 1.13). */
  layoutGuides: z.array(LayoutGuide).optional(),
});

/** Componente principal (desde 1.3): un marco que se puede reutilizar como instancias. */
const ComponentProps = z.object({
  type: z.literal('component'),
  ...sceneBase,
  ...geometry,
  cornerRadius: CornerRadius.default(0),
  clipsContent: z.boolean().default(true),
  /** Auto-layout (desde 1.6); sin él, los hijos se ubican libres. */
  layout: AutoLayout.optional(),
  /** Guías de columnas, filas y cuadrícula (desde 1.13). */
  layoutGuides: z.array(LayoutGuide).optional(),
  description: z.string().default(''),
  /** Propiedades del componente, por nombre (en una variante, están en su conjunto). */
  propertyDefinitions: PropertyDefinitions.default(() => ({})),
  codeBindings: CodeBindings.optional(),
});

/**
 * Conjunto de variantes (desde 1.4): un marco cuyos hijos son componentes. El nombre de cada
 * variante dice sus valores ("Tamaño=Grande, Estado=Activo").
 */
const ComponentSetProps = z.object({
  type: z.literal('componentSet'),
  ...sceneBase,
  ...geometry,
  cornerRadius: CornerRadius.default(0),
  clipsContent: z.boolean().default(true),
  /** Auto-layout (desde 1.6); sin él, los hijos se ubican libres. */
  layout: AutoLayout.optional(),
  /** Guías de columnas, filas y cuadrícula (desde 1.13). */
  layoutGuides: z.array(LayoutGuide).optional(),
  description: z.string().default(''),
  propertyDefinitions: PropertyDefinitions.default(() => ({})),
  codeBindings: CodeBindings.optional(),
});

/**
 * Instancia (desde 1.3): un marco cuyos hijos son copias de los del componente principal
 * `componentId` (cada una con su `componentRef`). Cuando cambia el componente, las copias se
 * actualizan salvo en lo que tienen en `overrides`.
 */
const InstanceProps = z.object({
  type: z.literal('instance'),
  ...sceneBase,
  ...geometry,
  cornerRadius: CornerRadius.default(0),
  clipsContent: z.boolean().default(true),
  /** Auto-layout (desde 1.6); sin él, los hijos se ubican libres. */
  layout: AutoLayout.optional(),
  /** Guías de columnas, filas y cuadrícula (desde 1.13). */
  layoutGuides: z.array(LayoutGuide).optional(),
  componentId: z.string(),
  /** Valores de las propiedades booleanas, de texto y de intercambio (desde 1.4). */
  propertyValues: z.record(z.string(), z.union([z.boolean(), z.string()])).optional(),
});

const GroupProps = z.object({
  type: z.literal('group'),
  ...sceneBase,
});

/** Operación de un nodo booleano (como en Figma). */
export const BooleanOperation = z
  .enum(['union', 'subtract', 'intersect', 'exclude'])
  .register(registry, {
    id: 'BooleanOperation',
    description:
      'Unión, resta (al primer hijo se le restan los demás), intersección o exclusión (par-impar).',
  });

const BooleanProps = z.object({
  type: z.literal('boolean'),
  ...sceneBase,
  ...paints,
  booleanOperation: BooleanOperation.default('union'),
});

/**
 * Sección (desde 1.11): una zona con nombre del lienzo para ordenar marcos, como en Figma. No
 * recorta ni tiene auto-layout; vive en la página o dentro de otra sección.
 */
const SectionProps = z.object({
  type: z.literal('section'),
  ...sceneBase,
  ...geometry,
});

/** Colores de las notas adhesivas (como los de FigJam). */
export const StickyColor = z
  .enum(['yellow', 'pink', 'green', 'blue', 'violet', 'orange', 'gray'])
  .register(registry, { id: 'StickyColor', description: 'Color de una nota adhesiva.' });

/**
 * Nota adhesiva (desde 1.12): una nota de la pizarra. Lleva dos textos que maneja el editor: el
 * primero es lo escrito y el segundo, el nombre de quien la hizo. Crece con lo escrito.
 */
const StickyProps = z.object({
  type: z.literal('sticky'),
  ...sceneBase,
  ...geometry,
  color: StickyColor.default('yellow'),
  author: z.string().default(''),
});

/** Formas de la Pizarra (como las de FigJam). */
export const ShapeWithTextKind = z
  .enum(['square', 'ellipse', 'diamond', 'triangle', 'parallelogram', 'cylinder', 'cloud', 'arrow'])
  .register(registry, { id: 'ShapeWithTextKind', description: 'Forma de una forma con texto.' });

/**
 * Forma con texto (desde 1.12): una forma de la pizarra con un texto centrado adentro, que maneja
 * el editor. Crece para que entre lo escrito.
 */
const ShapeWithTextProps = z.object({
  type: z.literal('shapeWithText'),
  ...sceneBase,
  ...geometry,
  shape: ShapeWithTextKind.default('square'),
});

/** Extremo de un conector (desde 1.12). */
export const ConnectorEnd = z
  .object({
    /** Id del objeto al que se pega; vacío o ausente: un punto suelto. */
    node: z.string().optional(),
    /** Lado del objeto donde se pega; `auto`, el que mira al otro extremo. */
    side: z.enum(['auto', 'top', 'right', 'bottom', 'left']).default('auto'),
    /**
     * El punto, en el espacio del contenedor del conector. Si está pegado, lo calcula el editor
     * (y queda como respaldo si el objeto se borra).
     */
    position: Point,
  })
  .register(registry, { id: 'ConnectorEnd', description: 'Extremo de un conector.' });

/** Punta de un conector. */
export const ConnectorCap = z
  .enum(['none', 'arrow', 'triangle', 'circle'])
  .register(registry, { id: 'ConnectorCap', description: 'Punta de un conector.' });

/**
 * Conector (desde 1.12): una línea que une dos objetos (o puntos) y los sigue cuando se mueven.
 * Su hijo opcional es un texto en el medio. `points` y `textBox` los calcula el editor.
 */
const ConnectorProps = z.object({
  type: z.literal('connector'),
  ...sceneBase,
  ...geometry,
  start: ConnectorEnd,
  end: ConnectorEnd,
  lineType: z.enum(['straight', 'elbowed', 'curved']).default('elbowed'),
  startCap: ConnectorCap.default('none'),
  endCap: ConnectorCap.default('arrow'),
  /**
   * El camino, en el espacio del conector: los vértices de la línea (recta o en codo) o los
   * cuatro puntos de la curva (inicio, dos de control, fin).
   */
  points: z.array(Point).default(() => []),
  /** Dónde va el texto, en el espacio del conector: la línea se corta ahí. */
  textBox: z
    .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
    .optional(),
});

export type SectionNode = z.output<typeof SectionProps> & { children: SceneNode[] };
export type ConnectorNode = z.output<typeof ConnectorProps> & { children: SceneNode[] };
export type ShapeWithTextNode = z.output<typeof ShapeWithTextProps> & { children: SceneNode[] };
export type StickyNode = z.output<typeof StickyProps> & { children: SceneNode[] };
export type FrameNode = z.output<typeof FrameProps> & { children: SceneNode[] };
export type GroupNode = z.output<typeof GroupProps> & { children: SceneNode[] };
export type BooleanNode = z.output<typeof BooleanProps> & { children: SceneNode[] };
export type ComponentNode = z.output<typeof ComponentProps> & { children: SceneNode[] };
export type InstanceNode = z.output<typeof InstanceProps> & { children: SceneNode[] };
export type ComponentSetNode = z.output<typeof ComponentSetProps> & { children: SceneNode[] };
export type SceneNode =
  | SectionNode
  | StickyNode
  | ShapeWithTextNode
  | ConnectorNode
  | FrameNode
  | ComponentSetNode
  | ComponentNode
  | InstanceNode
  | GroupNode
  | BooleanNode
  | RectangleNode
  | EllipseNode
  | PolygonNode
  | StarNode
  | LineNode
  | VectorNode
  | TextNode;

type SectionNodeInput = z.input<typeof SectionProps> & {
  children?: SceneNodeInput[] | undefined;
};
type StickyNodeInput = z.input<typeof StickyProps> & {
  children?: SceneNodeInput[] | undefined;
};
type ShapeWithTextNodeInput = z.input<typeof ShapeWithTextProps> & {
  children?: SceneNodeInput[] | undefined;
};
type ConnectorNodeInput = z.input<typeof ConnectorProps> & {
  children?: SceneNodeInput[] | undefined;
};
type FrameNodeInput = z.input<typeof FrameProps> & { children?: SceneNodeInput[] | undefined };
type GroupNodeInput = z.input<typeof GroupProps> & { children: SceneNodeInput[] };
type BooleanNodeInput = z.input<typeof BooleanProps> & { children: SceneNodeInput[] };
type ComponentNodeInput = z.input<typeof ComponentProps> & {
  children?: SceneNodeInput[] | undefined;
};
type InstanceNodeInput = z.input<typeof InstanceProps> & {
  children?: SceneNodeInput[] | undefined;
};
type ComponentSetNodeInput = z.input<typeof ComponentSetProps> & {
  children?: SceneNodeInput[] | undefined;
};
export type SceneNodeInput =
  | SectionNodeInput
  | StickyNodeInput
  | ShapeWithTextNodeInput
  | ConnectorNodeInput
  | FrameNodeInput
  | ComponentSetNodeInput
  | ComponentNodeInput
  | InstanceNodeInput
  | GroupNodeInput
  | BooleanNodeInput
  | z.input<typeof RectangleNode>
  | z.input<typeof EllipseNode>
  | z.input<typeof PolygonNode>
  | z.input<typeof StarNode>
  | z.input<typeof LineNode>
  | z.input<typeof VectorNode>
  | z.input<typeof TextNode>;

export const SceneNode: z.ZodType<SceneNode, SceneNodeInput> = z.lazy(() =>
  z.discriminatedUnion('type', [
    SectionNode,
    StickyNode,
    ShapeWithTextNode,
    ConnectorNode,
    FrameNode,
    ComponentNode,
    ComponentSetNode,
    InstanceNode,
    GroupNode,
    BooleanNode,
    RectangleNode,
    EllipseNode,
    PolygonNode,
    StarNode,
    LineNode,
    VectorNode,
    TextNode,
  ]),
);

export const SectionNode = SectionProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'SectionNode',
  description:
    'Sección (desde 1.11): zona con nombre del lienzo para ordenar marcos. Vive en la página o dentro de otra sección; no recorta.',
});

export const StickyNode = StickyProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'StickyNode',
  description:
    'Nota adhesiva (desde 1.12): sus hijos son el texto escrito y el nombre de quien la hizo; crece con lo escrito.',
});

export const ShapeWithTextNode = ShapeWithTextProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'ShapeWithTextNode',
  description:
    'Forma con texto (desde 1.12): su hijo es el texto centrado que maneja el editor; crece para que entre lo escrito.',
});

export const ConnectorNode = ConnectorProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'ConnectorNode',
  description:
    'Conector (desde 1.12): une dos objetos o puntos y los sigue; su hijo opcional es el texto del medio.',
});

export const FrameNode = FrameProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'FrameNode',
  description: 'Marco: contenedor con forma propia que puede recortar su contenido.',
});

export const GroupNode = GroupProps.extend({
  children: z.array(SceneNode).min(1),
}).register(registry, {
  id: 'GroupNode',
  description: 'Grupo: contenedor sin forma propia; su caja es la de sus hijos. Nunca está vacío.',
});

export const ComponentNode = ComponentProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'ComponentNode',
  description: 'Componente principal: un marco que se reutiliza en instancias (desde 1.3).',
});

export const ComponentSetNode = ComponentSetProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'ComponentSetNode',
  description: 'Conjunto de variantes: un marco con componentes como hijos (desde 1.4).',
});

export const InstanceNode = InstanceProps.extend({
  children: z.array(SceneNode).default(() => []),
}).register(registry, {
  id: 'InstanceNode',
  description:
    'Instancia de un componente (desde 1.3): sus hijos son copias de los del componente, con sus cambios propios en overrides.',
});

export const BooleanNode = BooleanProps.extend({
  children: z.array(SceneNode).min(1),
}).register(registry, {
  id: 'BooleanNode',
  description:
    'Operación booleana viva (desde 1.2): su forma es la combinación de las de sus hijos, pintada con sus propios rellenos y trazos. Como un grupo, su caja es la de sus hijos y nunca está vacío.',
});

registry.add(SceneNode, { id: 'SceneNode', description: 'Nodo de escena.' });

export const Guide = z
  .object({
    /** `x`: línea vertical en `offset`; `y`: línea horizontal. */
    axis: z.enum(['x', 'y']),
    offset: z.number(),
  })
  .register(registry, {
    id: 'Guide',
    description:
      'Guía de la página: una línea vertical (`axis: "x"`) u horizontal (`axis: "y"`) en la coordenada `offset`.',
  });

export const PageNode = z
  .object({
    id: Id,
    type: z.literal('page'),
    name: z.string().default(''),
    background: Color.default(() => ({ r: 26 / 255, g: 24 / 255, b: 32 / 255, a: 1 })),
    guides: z.array(Guide).default(() => []),
    variableModes: z.record(z.string(), z.string()).optional(),
    /** Marco donde empieza el prototipo de la página (1.10). */
    prototypeStart: Id.optional(),
    /** Estado de la página (desde 1.11), como en Figma: en curso, para revisar, completa o archivada. */
    status: z.enum(['in-progress', 'review', 'done', 'archived']).optional(),
    /** Modo en que se abre la página (desde 1.12): `whiteboard`, la pizarra. Sin él, diseño. */
    mode: z.enum(['design', 'whiteboard']).optional(),
    pluginData: PluginData.default(() => ({})),
    children: z.array(SceneNode).default(() => []),
  })
  .register(registry, { id: 'PageNode', description: 'Página del documento.' });

export const DocumentNode = z
  .object({
    id: Id,
    type: z.literal('document'),
    name: z.string().default(''),
    colorSpace: z.enum(['srgb', 'display-p3']).default('srgb'),
    /** Variables y estilos locales (desde 1.5). */
    variableCollections: z.array(VariableCollection).default(() => []),
    variables: z.array(Variable).default(() => []),
    styles: z.array(Style).default(() => []),
    pluginData: PluginData.default(() => ({})),
    children: z.array(PageNode).min(1),
  })
  .register(registry, {
    id: 'DocumentNode',
    description: 'Raíz del documento. Tiene al menos una página.',
  });

export type ExportSetting = z.output<typeof ExportSetting>;
export type BooleanOperation = z.output<typeof BooleanOperation>;
export type StickyColor = z.output<typeof StickyColor>;
export type ShapeWithTextKind = z.output<typeof ShapeWithTextKind>;
export type ConnectorEnd = z.output<typeof ConnectorEnd>;
export type ConnectorCap = z.output<typeof ConnectorCap>;
export type ComponentPropertyDefinition = z.output<typeof ComponentPropertyDefinition>;
export type CornerRadius = z.output<typeof CornerRadius>;
export type RectangleNode = z.output<typeof RectangleNode>;
export type EllipseNode = z.output<typeof EllipseNode>;
export type PolygonNode = z.output<typeof PolygonNode>;
export type StarNode = z.output<typeof StarNode>;
export type LineNode = z.output<typeof LineNode>;
export type VectorNode = z.output<typeof VectorNode>;
export type TextNode = z.output<typeof TextNode>;
export type Guide = z.output<typeof Guide>;
export type PageNode = z.output<typeof PageNode>;
export type DocumentNode = z.output<typeof DocumentNode>;
