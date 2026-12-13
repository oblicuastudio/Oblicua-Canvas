import type { Matrix, NodeId, Rect, Vec2 } from '@oblicua-canvas/core';
import type { BlendMode, SceneNodeType } from '@oblicua-canvas/format';
import type { PathCommand, PathData } from '@oblicua-canvas/vector';

/**
 * Escena neutral: lo que el backend necesita para dibujar, sin tipos de Skia ni del modelo.
 * Son datos planos (se pueden serializar), así el render podría correr en un Worker
 * (docs/arquitectura.md §4.5).
 */

/** Color RGBA con canales de 0 a 1, en sRGB. */
export interface RGBA {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export interface GradientStop {
  readonly position: number;
  readonly color: RGBA;
}

export type GradientKind = 'linear' | 'radial' | 'angular' | 'diamond';

/**
 * Pintura de relleno o de trazo. `opacity` y `blendMode` son los de la pintura;
 * la opacidad y la fusión del nodo van en el `SceneItem`.
 */
export type ScenePaint =
  | {
      readonly kind: 'solid';
      readonly color: RGBA;
      readonly opacity: number;
      readonly blendMode: BlendMode;
    }
  | {
      readonly kind: GradientKind;
      readonly stops: readonly GradientStop[];
      /**
       * Del espacio del gradiente al espacio local del nodo. En el espacio del gradiente,
       * el lineal va de (0, 0,5) a (1, 0,5); el radial y el diamante tienen centro en
       * (0,5, 0,5) y llegan a (1, 0,5); el angular arranca en (1, 0,5) y gira en sentido horario.
       */
      readonly matrix: Matrix;
      readonly opacity: number;
      readonly blendMode: BlendMode;
    }
  | SceneImagePaint;

/** Imagen como relleno, ya ubicada en el nodo. */
export interface SceneImagePaint {
  readonly kind: 'image';
  /** SHA-256 de los bytes (la clave del asset). */
  readonly asset: string;
  readonly imageSize: { readonly width: number; readonly height: number };
  /** De los píxeles de la imagen al espacio local del nodo. */
  readonly matrix: Matrix;
  /** `repeat` en mosaico; `decal` deja transparente lo que queda fuera de la imagen. */
  readonly tile: 'decal' | 'repeat';
  /** Matriz de color 4×5 por filas (exposición, contraste, saturación), si cambia algo. */
  readonly colorMatrix: readonly number[] | undefined;
  readonly opacity: number;
  readonly blendMode: BlendMode;
}

/** Efecto visible de un nodo, con el desenfoque como sigma de Skia (radio de Figma / 2). */
export type SceneEffect = SceneShadow | SceneBlur;

export interface SceneShadow {
  readonly kind: 'drop-shadow' | 'inner-shadow';
  readonly color: RGBA;
  readonly offset: Vec2;
  readonly sigma: number;
  readonly spread: number;
}

export interface SceneBlur {
  readonly kind: 'layer-blur' | 'background-blur';
  readonly sigma: number;
}

/** Geometría propia del nodo, en coordenadas locales. */
export type SceneGeometry =
  | {
      readonly kind: 'rect';
      readonly width: number;
      readonly height: number;
      /** `[arriba-izq, arriba-der, abajo-der, abajo-izq]`. */
      readonly radii: readonly [number, number, number, number];
    }
  | { readonly kind: 'ellipse'; readonly width: number; readonly height: number }
  | {
      readonly kind: 'path';
      /** Áreas que se rellenan (y que recortan los trazos de adentro y de afuera). */
      readonly fill: readonly PathData[];
      /** Contorno que se traza. */
      readonly outline: readonly PathCommand[];
    };

export type StrokeAlign = 'inside' | 'center' | 'outside';

export interface SceneStroke {
  readonly paints: readonly ScenePaint[];
  readonly weight: number;
  /** En formas abiertas (líneas, vectores sin regiones) siempre es `center`. */
  readonly align: StrokeAlign;
  /** Largos de guion y espacio; siempre una cantidad par (vacío = continuo). */
  readonly dashes: readonly number[];
  readonly cap: 'none' | 'round' | 'square';
  readonly join: 'miter' | 'round' | 'bevel';
  readonly miterLimit: number;
}

/** Estilo de un tramo de texto, ya resuelto (el espaciado está en px). */
export interface SceneTextStyle {
  readonly fontFamily: string;
  readonly fontWeight: number;
  readonly italic: boolean;
  readonly fontSize: number;
  /** Alto de línea en px, o `undefined` para el de la fuente ("Auto"). */
  readonly lineHeight: number | undefined;
  /** Espaciado entre letras en px. */
  readonly letterSpacing: number;
  readonly decoration: 'none' | 'underline' | 'strikethrough';
}

/** Un tramo de texto con un mismo estilo. */
export interface SceneTextSpan {
  /** Caracteres ya transformados (mayúsculas, minúsculas o tipo título), con el mismo largo. */
  readonly text: string;
  readonly style: SceneTextStyle;
  /** Rellenos propios del tramo; sin ellos, los del texto. */
  readonly fills?: readonly ScenePaint[];
}

/** Un párrafo con lista o sangría (ADR 0069), en índices UTF-16 del texto. */
export interface SceneParagraph {
  readonly start: number;
  /** Fin sin el salto de línea. */
  readonly end: number;
  readonly list: 'none' | 'bullet' | 'ordered';
  readonly indent: number;
  /** Viñeta o número que se dibuja al costado ("•", "1.", "a."…). */
  readonly marker?: string;
}

/** Contenido y diseño de un texto, sin tipos de Skia. */
export interface SceneText {
  readonly spans: readonly SceneTextSpan[];
  /**
   * Párrafos, solo si alguno tiene lista o sangría: entonces cada uno de esos va en su propio
   * bloque, corrido por su sangría. Sin esto, el texto es un solo bloque.
   */
  readonly paragraphs?: readonly SceneParagraph[];
  readonly align: 'left' | 'center' | 'right' | 'justify';
  readonly verticalAlign: 'top' | 'center' | 'bottom';
  readonly autoResize: 'none' | 'height' | 'width-and-height';
  /** Tamaño guardado en el documento. */
  readonly width: number;
  readonly height: number;
}

/** Un nodo de escena listo para dibujar. */
export interface SceneItem {
  readonly id: NodeId;
  readonly type: SceneNodeType;
  /** Página que lo contiene. */
  readonly page: NodeId;
  /** Contenedor directo (otro nodo o la página). */
  readonly parent: NodeId;
  /** Hijos en orden de pintado (el primero queda abajo). */
  readonly children: readonly NodeId[];
  readonly visible: boolean;
  readonly opacity: number;
  readonly blendMode: BlendMode;
  /** Bloqueado: se dibuja, pero no se puede elegir en el lienzo. */
  readonly locked: boolean;
  /** Transformación relativa al contenedor. */
  readonly transform: Matrix;
  /** Transformación del nodo a la página. */
  readonly worldTransform: Matrix;
  /** Caja del nodo en su propio espacio (`size`); los grupos no tienen. */
  readonly box: Rect | undefined;
  /** Sin geometría propia: grupos. */
  readonly geometry: SceneGeometry | undefined;
  readonly fills: readonly ScenePaint[];
  readonly stroke: SceneStroke | undefined;
  /** Solo en los textos: lo que se escribe, con sus estilos. */
  readonly text: SceneText | undefined;
  /** Efectos visibles, en orden. */
  readonly effects: readonly SceneEffect[];
  /** Máscara: no se ve y recorta a los hermanos que tiene encima. */
  readonly isMask: boolean;
  readonly maskType: 'alpha' | 'vector' | 'luminance';
  /** Marcos que recortan a sus hijos con su propia forma. */
  readonly clipsContent: boolean;
  /**
   * Caja de lo que dibuja el propio nodo (sin hijos), con el trazo, en coordenadas de la
   * página. Es conservadora: sirve para descartar lo que queda fuera de la vista.
   */
  readonly bounds: Rect | undefined;
}

export interface ScenePage {
  readonly id: NodeId;
  readonly background: RGBA;
  readonly children: readonly NodeId[];
}

/** Qué cambió en la escena después de aplicar un cambio del documento. */
export interface SceneChanges {
  /** Nodos creados o reconstruidos. */
  readonly updated: ReadonlySet<NodeId>;
  readonly removed: ReadonlySet<NodeId>;
  /** Cambió la lista de páginas, el fondo o los hijos directos de alguna página. */
  readonly pages: boolean;
}
