import type { Rect } from '@oblicua-canvas/core';
import type {
  CanvasKit,
  FontCollection,
  Paint,
  Paragraph,
  TextStyle as SkTextStyle,
  TypefaceFontProvider,
} from 'canvaskit-wasm';
import type { RGBA, SceneText, SceneTextStyle } from '../scene/types';
import { sceneTextOf } from './content';
import { type FontFace, type FontLibrary, familyKey } from './fonts';
import { TextGeometry } from './geometry';

/** Ancho "sin límite" para medir un texto de ancho automático. */
const UNBOUNDED = 1e6;
/** Cuántas mediciones se guardan (las más recientes). */
const MEASURE_CACHE_SIZE = 2000;

/** Un párrafo armado y ubicado en el espacio local del nodo. */
export interface TextLayout {
  readonly paragraph: Paragraph;
  /** Desplazamiento del párrafo dentro de la caja (alineación vertical). */
  readonly x: number;
  readonly y: number;
  /** Ancho con el que se armó el párrafo. */
  readonly width: number;
  readonly height: number;
}

/** Lo que necesita la escena para saber cuánto ocupa un texto (puede salirse de su caja). */
export interface TextLayouter {
  /** Lo que dibuja el texto, en su espacio local. */
  extent(text: SceneText): Rect;
}

/** Datos de un nodo de texto que hacen falta para medirlo (ver el puerto de `core`). */
export type MeasurableText = Parameters<typeof sceneTextOf>[0];

/** Texto suelto del overlay (nombres de marcos, distancias). */
export interface LabelStyle {
  readonly fontSize: number;
  readonly color: RGBA;
  readonly weight?: number;
}

/**
 * Motor de texto sobre SkParagraph (HarfBuzz para la forma de las letras, ICU para los cortes
 * de línea y el texto bidireccional). Registra en Skia las fuentes de la biblioteca, arma
 * párrafos y mide textos con caché. Lo comparten el render (dibujar), la escena (cuánto
 * ocupa) y la sesión (tamaño automático, ver `TextMeasurer` en `core`).
 */
export class TextEngine implements TextLayouter {
  readonly ck: CanvasKit;
  readonly library: FontLibrary;
  private provider: TypefaceFontProvider;
  private collection: FontCollection;
  /** Alias registrado en Skia de cada archivo (una familia propia por archivo). */
  private readonly registered = new Map<FontFace['files'][number]['key'], string>();
  private readonly measures = new Map<string, { width: number; height: number }>();
  private readonly labels = new Map<string, Paragraph>();
  private readonly missing = new Set<number>();
  private readonly missingListeners = new Set<(codepoints: readonly number[]) => void>();
  private readonly fontListeners = new Set<() => void>();
  private transparent: Paint | undefined;
  private stale = false;
  private readonly unsubscribe: () => void;

  constructor(ck: CanvasKit, library: FontLibrary) {
    this.ck = ck;
    this.library = library;
    this.provider = ck.TypefaceFontProvider.Make();
    this.collection = this.makeCollection();
    this.unsubscribe = library.onChange(() => {
      this.stale = true;
      this.measures.clear();
      this.dropLabels();
      for (const listener of this.fontListeners) listener();
    });
    this.sync();
  }

  /** Avisa cuando cambian las fuentes (hay que volver a armar los textos). */
  onFontsChange(listener: () => void): () => void {
    this.fontListeners.add(listener);
    return () => this.fontListeners.delete(listener);
  }

  /** Avisa los caracteres que ninguna fuente pudo dibujar (para buscar una de reemplazo). */
  onMissingCharacters(listener: (codepoints: readonly number[]) => void): () => void {
    this.missingListeners.add(listener);
    return () => this.missingListeners.delete(listener);
  }

  // ── Medir ────────────────────────────────────────────────────────────────────

  /**
   * Tamaño de un texto según su modo: en "ancho automático", el ancho y el alto que ocupa;
   * en "alto automático", el alto para su ancho; con tamaño fijo, el tamaño que ya tiene.
   */
  measure(node: MeasurableText): { width: number; height: number } {
    if (node.autoResize === 'none') return { ...node.size };
    const text = sceneTextOf(node);
    const key = `${node.autoResize === 'height' ? node.size.width : '∞'}|${JSON.stringify(text.spans)}|${text.align}`;
    const cached = this.measures.get(key);
    if (cached) {
      // Al usarla pasa al final: así se descartan primero las que no se usan.
      this.measures.delete(key);
      this.measures.set(key, cached);
      return { ...cached };
    }
    const paragraph = this.build(text, undefined);
    let size: { width: number; height: number };
    try {
      if (node.autoResize === 'width-and-height') {
        paragraph.layout(UNBOUNDED);
        size = {
          width: ceil(paragraph.getMaxIntrinsicWidth()),
          height: ceil(paragraph.getHeight()),
        };
      } else {
        paragraph.layout(Math.max(0, node.size.width));
        size = { width: node.size.width, height: ceil(paragraph.getHeight()) };
      }
    } finally {
      paragraph.delete();
    }
    this.measures.set(key, size);
    if (this.measures.size > MEASURE_CACHE_SIZE) {
      const oldest = this.measures.keys().next().value;
      if (oldest !== undefined) this.measures.delete(oldest);
    }
    return { ...size };
  }

  /** Cuántas mediciones hay en caché (para los tests). */
  get cachedMeasures(): number {
    return this.measures.size;
  }

  // ── Armar ────────────────────────────────────────────────────────────────────

  /**
   * Arma y ubica el párrafo de un texto, pintado con `paint` (sin pintura: negro). Quien lo
   * pide es dueño del párrafo y lo libera con `delete`.
   */
  layout(text: SceneText, paint?: Paint | ((span: number) => Paint | undefined)): TextLayout {
    const paragraph = this.build(text, paint);
    let width = Math.max(0, text.width);
    if (text.autoResize === 'width-and-height') {
      // El ancho guardado puede quedar corto si cambió la fuente: un texto de ancho
      // automático nunca se corta por ancho.
      paragraph.layout(UNBOUNDED);
      width = Math.max(width, ceil(paragraph.getMaxIntrinsicWidth()));
    }
    paragraph.layout(width);
    const height = paragraph.getHeight();
    const free = text.height - height;
    const y =
      text.autoResize === 'none'
        ? text.verticalAlign === 'center'
          ? free / 2
          : text.verticalAlign === 'bottom'
            ? free
            : 0
        : 0;
    return { paragraph, x: 0, y, width, height };
  }

  /**
   * Consultas de posición (cursor, selección, punto → carácter) sobre un texto, para
   * editarlo. Quien la pide la libera con `dispose`.
   */
  geometry(text: SceneText, characters: string): TextGeometry {
    return new TextGeometry(this.ck, this.layout(text), characters);
  }

  extent(text: SceneText): Rect {
    const { paragraph, y, width, height } = this.layout(text);
    paragraph.delete();
    const top = Math.min(0, y);
    const bottom = Math.max(text.height, y + height);
    return { x: 0, y: top, width: Math.max(text.width, width), height: bottom - top };
  }

  /**
   * Párrafo de una línea para el overlay (en píxeles de pantalla), con la fuente de la
   * interfaz. Se guarda en caché: no hay que liberarlo.
   */
  label(text: string, style: LabelStyle, maxWidth?: number): Paragraph {
    this.sync();
    const key = `${text}|${style.fontSize}|${style.weight ?? 500}|${style.color.r},${style.color.g},${style.color.b},${style.color.a}|${maxWidth ?? ''}`;
    let paragraph = this.labels.get(key);
    if (!paragraph) {
      const ck = this.ck;
      const builder = ck.ParagraphBuilder.MakeFromFontCollection(
        new ck.ParagraphStyle({
          textStyle: this.skStyle({
            fontFamily: this.library.fallbackFamilies[0] ?? '',
            fontWeight: style.weight ?? 500,
            italic: false,
            fontSize: style.fontSize,
            lineHeight: undefined,
            letterSpacing: 0,
            decoration: 'none',
          }),
          maxLines: 1,
          ellipsis: '…',
        }),
        this.collection,
      );
      builder.pushStyle(
        new ck.TextStyle({
          ...this.skStyle({
            fontFamily: this.library.fallbackFamilies[0] ?? '',
            fontWeight: style.weight ?? 500,
            italic: false,
            fontSize: style.fontSize,
            lineHeight: undefined,
            letterSpacing: 0,
            decoration: 'none',
          }),
          color: ck.Color4f(style.color.r, style.color.g, style.color.b, style.color.a),
        }),
      );
      builder.addText(text);
      paragraph = builder.build();
      builder.delete();
      paragraph.layout(maxWidth ?? UNBOUNDED);
      if (this.labels.size > 500) this.dropLabels();
      this.labels.set(key, paragraph);
    }
    return paragraph;
  }

  /** Ancho de una etiqueta del overlay, en píxeles de pantalla. */
  labelWidth(text: string, style: LabelStyle): number {
    return this.label(text, style).getMaxIntrinsicWidth();
  }

  dispose(): void {
    this.unsubscribe();
    this.dropLabels();
    this.transparent?.delete();
    this.collection.delete();
    this.provider.delete();
    this.fontListeners.clear();
    this.missingListeners.clear();
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private build(
    text: SceneText,
    paint: Paint | ((span: number) => Paint | undefined) | undefined,
  ): Paragraph {
    this.sync();
    const ck = this.ck;
    const first = text.spans[0]?.style;
    const builder = ck.ParagraphBuilder.MakeFromFontCollection(
      new ck.ParagraphStyle({
        textAlign:
          text.align === 'center'
            ? ck.TextAlign.Center
            : text.align === 'right'
              ? ck.TextAlign.Right
              : text.align === 'justify'
                ? ck.TextAlign.Justify
                : ck.TextAlign.Left,
        ...(first ? { textStyle: this.skStyle(first) } : {}),
        // Sin redondear los anchos de línea: el texto ocupa lo mismo en cualquier zoom.
        applyRoundingHack: false,
        replaceTabCharacters: true,
      }),
      this.collection,
    );
    try {
      this.transparent ??= (() => {
        const clear = new ck.Paint();
        clear.setColor(ck.TRANSPARENT);
        return clear;
      })();
      const transparent = this.transparent;
      text.spans.forEach((span, index) => {
        const style = new ck.TextStyle(this.skStyle(span.style));
        if (paint) {
          const own = typeof paint === 'function' ? paint(index) : paint;
          builder.pushPaintStyle(style, own ?? transparent, transparent);
        } else {
          builder.pushStyle({ ...style, color: ck.BLACK });
        }
        builder.addText(span.text);
        builder.pop();
      });
      const paragraph = builder.build();
      return paragraph;
    } finally {
      builder.delete();
    }
  }

  private skStyle(style: SceneTextStyle): SkTextStyle {
    const ck = this.ck;
    return {
      fontFamilies: this.familiesFor(style),
      fontSize: style.fontSize,
      fontStyle: {
        weight: { value: style.fontWeight } as never,
        slant: style.italic ? ck.FontSlant.Italic : ck.FontSlant.Upright,
      },
      fontVariations: [{ axis: 'wght', value: style.fontWeight }],
      letterSpacing: style.letterSpacing,
      ...(style.lineHeight !== undefined && style.fontSize > 0
        ? { heightMultiplier: style.lineHeight / style.fontSize, halfLeading: true }
        : {}),
      decoration:
        style.decoration === 'underline'
          ? ck.UnderlineDecoration
          : style.decoration === 'strikethrough'
            ? ck.LineThroughDecoration
            : ck.NoDecoration,
      decorationThickness: 1,
    };
  }

  /** Alias de Skia para el estilo: los archivos de la cara elegida y los de reemplazo. */
  private familiesFor(style: SceneTextStyle): string[] {
    const families: string[] = [];
    const resolved = this.library.resolve(style.fontFamily, style.fontWeight, style.italic);
    if (resolved) families.push(...this.aliasesOf(resolved.face));
    for (const family of this.library.fallbackFamilies) {
      if (resolved && familyKey(family) === familyKey(resolved.face.family)) continue;
      const fallback = this.library.resolve(family, style.fontWeight, style.italic);
      if (fallback && !fallback.fallback) families.push(...this.aliasesOf(fallback.face));
    }
    return families.length > 0 ? families : ['sans-serif'];
  }

  private aliasesOf(face: FontFace): string[] {
    return face.files
      .map((file) => this.registered.get(file.key))
      .filter((alias): alias is string => alias !== undefined);
  }

  /** Registra en Skia los archivos nuevos de la biblioteca. */
  private sync(): void {
    if (!this.stale && this.registered.size > 0) return;
    this.stale = false;
    let added = false;
    for (const family of this.library.families()) {
      for (const face of this.library.facesOf(family)) {
        for (const file of face.files) {
          if (this.registered.has(file.key)) continue;
          const alias = `oblicua-canvas-${this.registered.size}`;
          this.provider.registerFont(file.bytes, alias);
          this.registered.set(file.key, alias);
          added = true;
        }
      }
    }
    if (added) {
      // La colección guarda en caché lo que ya buscó: con fuentes nuevas, se arma otra.
      this.collection.delete();
      this.collection = this.makeCollection();
    }
  }

  private makeCollection(): FontCollection {
    const collection = this.ck.FontCollection.Make();
    collection.setDefaultFontManager(this.provider);
    return collection;
  }

  private dropLabels(): void {
    for (const paragraph of this.labels.values()) paragraph.delete();
    this.labels.clear();
  }

  /** Junta los caracteres sin fuente de un párrafo y los avisa. */
  reportMissing(paragraph: Paragraph): void {
    if (this.missingListeners.size === 0) return;
    const fresh = paragraph.unresolvedCodepoints().filter((code) => !this.missing.has(code));
    if (fresh.length === 0) return;
    for (const code of fresh) this.missing.add(code);
    for (const listener of this.missingListeners) listener(fresh);
  }
}

/** Redondea hacia arriba a centésimas (sin restos de coma flotante). */
function ceil(value: number): number {
  return Math.ceil(Math.round(value * 1e6) / 1e4) / 100;
}
