import fontkit from '@cantoo/fontkit';
import {
  appendBezierCurve,
  beginText,
  clip,
  clipEvenOdd,
  closePath,
  concatTransformationMatrix,
  drawObject,
  endPath,
  endText,
  fill,
  fillEvenOdd,
  LineCapStyle,
  LineJoinStyle,
  lineTo,
  moveTo,
  PDFDocument,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  StandardFonts,
  setDashPattern,
  setFillingRgbColor,
  setFontAndSize,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  setTextMatrix,
  showText,
  stroke,
} from '@cantoo/pdf-lib';
import { invert, type Matrix, multiply, type NodeId, type Rect } from '@oblicua-canvas/core';
import type {
  Scene,
  SceneGeometry,
  SceneItem,
  ScenePaint,
  SceneStroke,
  SceneText,
  TextEngine,
} from '@oblicua-canvas/renderer';
import { ellipsePath, type PathCommand, roundedRectPath } from '@oblicua-canvas/vector';
import { subtreeBounds } from './svg';

/**
 * PDF vectorial desde la escena (H17, ADR 0034), con pdf-lib (el fork mantenido de Cantoo).
 * Formas, trazos, textos (con sus fuentes embebidas) y recortes van como vectores. Lo que PDF
 * no expresa igual que el lienzo (gradientes, imágenes, efectos, máscaras, modos de fusión,
 * opacidad de grupos) se rasteriza solo para ese nodo, con el mismo motor que la pantalla.
 * Cada capa exportada es una página, del tamaño de lo que dibuja.
 */
export interface PdfExportOptions {
  /** Motor de texto: cortes de línea reales. Sin él, una línea por salto. */
  text?: TextEngine | undefined;
  /** Bytes de la fuente de un tramo (TTF/OTF). Sin ellos, Helvetica (solo latín). */
  fontOf?:
    | ((family: string, weight: number, italic: boolean) => Uint8Array | undefined)
    | undefined;
  /** Rasteriza un nodo (con sus hijos) en PNG, con su caja en la página. */
  raster?: ((id: NodeId) => { png: Uint8Array; rect: Rect } | undefined) | undefined;
  /** Título del documento PDF. */
  title?: string | undefined;
}

export async function exportPdf(
  scene: Scene,
  ids: readonly NodeId[],
  options: PdfExportOptions = {},
): Promise<Uint8Array | undefined> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  if (options.title) pdf.setTitle(options.title);
  pdf.setProducer('Oblicua Canvas');
  const writer = new PdfWriter(pdf, scene, options);
  let pages = 0;
  for (const id of ids) {
    const item = scene.get(id);
    const bounds = subtreeBounds(scene, id);
    if (!item || !bounds || bounds.width <= 0 || bounds.height <= 0) continue;
    await writer.page(item, bounds);
    pages++;
  }
  if (pages === 0) return undefined;
  return pdf.save();
}

type Op = PDFOperator;

class PdfWriter {
  private readonly pdf: PDFDocument;
  private readonly scene: Scene;
  private readonly options: PdfExportOptions;
  private readonly fonts = new Map<string, PDFFont>();
  private page_: PDFPage | undefined;
  private readonly states = new Map<string, string>();

  constructor(pdf: PDFDocument, scene: Scene, options: PdfExportOptions) {
    this.pdf = pdf;
    this.scene = scene;
    this.options = options;
  }

  async page(item: SceneItem, bounds: Rect): Promise<void> {
    const page = this.pdf.addPage([bounds.width, bounds.height]);
    this.page_ = page;
    this.states.clear();
    // De la página de Oblicua Canvas (y hacia abajo) a la del PDF (y hacia arriba), con el origen en la caja.
    const base: Matrix = [1, 0, 0, -1, -bounds.x, bounds.height + bounds.y];
    const ops: Op[] = [pushGraphicsState(), concatTransformationMatrix(...base)];
    // La raíz va con su transformación en la página (el espacio de arriba ya es la página).
    await this.item(ops, item, item.worldTransform, [1, 0, 0, 1, 0, 0]);
    ops.push(popGraphicsState());
    page.pushOperators(...ops);
  }

  // ── Nodos ────────────────────────────────────────────────────────────────────

  private async item(ops: Op[], item: SceneItem, transform: Matrix, outer: Matrix): Promise<void> {
    if (!item.visible || item.isMask) return;
    const current = multiply(outer, transform);
    if (this.needsRaster(item)) {
      await this.rasterized(ops, item, outer);
      return;
    }
    ops.push(pushGraphicsState(), concatTransformationMatrix(...transform));
    if (item.opacity < 1) this.alpha(ops, item.opacity);
    const geometry = item.geometry;
    if (geometry) {
      if (item.text) {
        if (!(await this.text(ops, item, item.text))) {
          ops.push(popGraphicsState());
          await this.rasterized(ops, item, outer);
          return;
        }
      } else {
        this.fills(ops, item, geometry);
      }
    }
    if (item.type !== 'boolean' && item.children.length > 0) {
      if (item.clipsContent && geometry) {
        ops.push(pushGraphicsState());
        this.shape(ops, geometry);
        ops.push(clip(), endPath());
      }
      for (const child of item.children) {
        const childItem = this.scene.get(child);
        if (childItem) await this.item(ops, childItem, childItem.transform, current);
      }
      if (item.clipsContent && geometry) ops.push(popGraphicsState());
    }
    if (geometry && item.stroke && !item.text) this.strokes(ops, geometry, item.stroke);
    ops.push(popGraphicsState());
  }

  /** Lo que PDF no dibuja como el lienzo: va como imagen, solo ese nodo. */
  private needsRaster(item: SceneItem): boolean {
    if (item.effects.length > 0) return true;
    if (item.blendMode !== 'normal' && item.blendMode !== 'pass-through') return true;
    if (item.opacity < 1 && item.children.length > 0) return true;
    const plain = (paints: readonly ScenePaint[]) =>
      paints.every((paint) => paint.kind === 'solid' && paint.blendMode === 'normal');
    if (!plain(item.fills) || !plain(item.stroke?.paints ?? [])) return true;
    if (item.text?.spans.some((span) => span.fills && !plain(span.fills))) return true;
    if (item.children.some((child) => this.scene.get(child)?.isMask)) return true;
    return false;
  }

  /**
   * Dibuja el nodo como imagen en su caja de la página. `outer` lleva del espacio actual a
   * la página de Oblicua Canvas: se deshace para ubicar la imagen.
   */
  private async rasterized(ops: Op[], item: SceneItem, outer: Matrix): Promise<void> {
    const result = this.options.raster?.(item.id);
    const page = this.page_;
    const back = invert(outer);
    if (!result || !page || !back) return;
    const image = await this.pdf.embedPng(result.png);
    const name = page.node.newXObject('Im', image.ref).asString();
    const { x, y, width, height } = result.rect;
    ops.push(
      pushGraphicsState(),
      concatTransformationMatrix(...back),
      concatTransformationMatrix(width, 0, 0, -height, x, y + height),
      drawObject(name),
      popGraphicsState(),
    );
  }

  // ── Pinturas y formas ────────────────────────────────────────────────────────

  private fills(ops: Op[], item: SceneItem, geometry: SceneGeometry): void {
    for (const paint of item.fills) {
      if (paint.kind !== 'solid') continue;
      ops.push(pushGraphicsState());
      this.alpha(ops, paint.color.a * paint.opacity);
      ops.push(setFillingRgbColor(paint.color.r, paint.color.g, paint.color.b));
      if (geometry.kind === 'path') {
        for (const area of geometry.fill) {
          this.commands(ops, area.commands);
          ops.push(area.fillRule === 'evenodd' ? fillEvenOdd() : fill());
        }
      } else {
        this.shape(ops, geometry);
        ops.push(fill());
      }
      ops.push(popGraphicsState());
    }
  }

  private strokes(ops: Op[], geometry: SceneGeometry, strokeInfo: SceneStroke): void {
    const outline = geometry.kind === 'path' ? geometry.outline : undefined;
    for (const paint of strokeInfo.paints) {
      if (paint.kind !== 'solid') continue;
      ops.push(pushGraphicsState());
      const width = strokeInfo.align === 'center' ? strokeInfo.weight : strokeInfo.weight * 2;
      // Adentro: recortado a la forma; afuera: recortado a todo menos la forma.
      if (strokeInfo.align === 'inside') {
        this.area(ops, geometry);
        ops.push(clip(), endPath());
      } else if (strokeInfo.align === 'outside') {
        const big = 1e5;
        this.commands(ops, [
          ['M', -big, -big],
          ['L', big, -big],
          ['L', big, big],
          ['L', -big, big],
          ['Z'],
        ]);
        this.area(ops, geometry);
        ops.push(clipEvenOdd(), endPath());
      }
      this.alpha(ops, paint.color.a * paint.opacity, true);
      ops.push(
        setStrokingRgbColor(paint.color.r, paint.color.g, paint.color.b),
        setLineWidth(width),
        setLineCap(
          strokeInfo.cap === 'round'
            ? LineCapStyle.Round
            : strokeInfo.cap === 'square'
              ? LineCapStyle.Projecting
              : LineCapStyle.Butt,
        ),
        setLineJoin(
          strokeInfo.join === 'round'
            ? LineJoinStyle.Round
            : strokeInfo.join === 'bevel'
              ? LineJoinStyle.Bevel
              : LineJoinStyle.Miter,
        ),
      );
      if (strokeInfo.dashes.length > 0) ops.push(setDashPattern([...strokeInfo.dashes], 0));
      if (outline) this.commands(ops, outline);
      else this.shape(ops, geometry);
      ops.push(stroke(), popGraphicsState());
    }
  }

  /** El área de la forma (en paths, la unión de sus regiones). */
  private area(ops: Op[], geometry: SceneGeometry): void {
    if (geometry.kind === 'path') {
      for (const area of geometry.fill) this.commands(ops, area.commands);
    } else {
      this.shape(ops, geometry);
    }
  }

  private shape(ops: Op[], geometry: SceneGeometry): void {
    switch (geometry.kind) {
      case 'rect':
        this.commands(ops, roundedRectPath(geometry.width, geometry.height, geometry.radii));
        break;
      case 'ellipse':
        this.commands(ops, ellipsePath(geometry.width, geometry.height));
        break;
      case 'path':
        for (const area of geometry.fill) this.commands(ops, area.commands);
        break;
    }
  }

  private commands(ops: Op[], commands: readonly PathCommand[]): void {
    for (const command of commands) {
      switch (command[0]) {
        case 'M':
          ops.push(moveTo(command[1], command[2]));
          break;
        case 'L':
          ops.push(lineTo(command[1], command[2]));
          break;
        case 'C':
          ops.push(
            appendBezierCurve(
              command[1],
              command[2],
              command[3],
              command[4],
              command[5],
              command[6],
            ),
          );
          break;
        case 'Z':
          ops.push(closePath());
          break;
      }
    }
  }

  /** Opacidad con un ExtGState (uno por valor, reutilizado en la página). */
  private alpha(ops: Op[], value: number, strokeOnly = false): void {
    if (value >= 1) return;
    const page = this.page_;
    if (!page) return;
    const key = `${strokeOnly ? 's' : 'f'}${value.toFixed(3)}`;
    let name = this.states.get(key);
    if (!name) {
      const dict = this.pdf.context.obj({ Type: 'ExtGState', ca: value, CA: value });
      name = page.node.newExtGState('GS', dict).asString();
      this.states.set(key, name);
    }
    ops.push(setGraphicsState(name));
  }

  // ── Texto ────────────────────────────────────────────────────────────────────

  /** Devuelve `false` si algún carácter no se puede escribir con la fuente (va rasterizado). */
  private async text(ops: Op[], item: SceneItem, text: SceneText): Promise<boolean> {
    const page = this.page_;
    if (!page) return false;
    const characters = text.spans.map((span) => span.text).join('');
    const body: Op[] = [];
    // Las líneas del texto y las viñetas y números de las listas (ADR 0069).
    const groups = [
      { text, characters, lines: this.lines(text, characters) },
      ...this.markerTexts(text, characters).map((marker) => ({
        text: marker.text,
        characters: marker.characters,
        lines: [marker.line],
      })),
    ];
    for (const group of groups)
      for (const line of group.lines) {
        const { text, characters } = group;
        let offset = 0;
        let x = line.left;
        for (const span of text.spans) {
          const start = Math.max(line.start, offset);
          const end = Math.min(line.end, offset + span.text.length);
          offset += span.text.length;
          if (end <= start) continue;
          const piece = characters.slice(start, end).replace(/\n/g, '');
          if (!piece) continue;
          const paint = (span.fills ?? item.fills)[0];
          if (paint?.kind !== 'solid') continue;
          const font = await this.font(
            span.style.fontFamily,
            span.style.fontWeight,
            span.style.italic,
          );
          let encoded: ReturnType<PDFFont['encodeText']>;
          try {
            encoded = font.encodeText(piece);
          } catch {
            return false;
          }
          const name = page.node.newFontDictionary(font.name, font.ref).asString();
          body.push(
            setFillingRgbColor(paint.color.r, paint.color.g, paint.color.b),
            setFontAndSize(name, span.style.fontSize),
            // El espacio del nodo tiene la y hacia abajo: el texto se endereza.
            setTextMatrix(1, 0, 0, -1, x, line.baseline),
            showText(encoded),
          );
          x +=
            font.widthOfTextAtSize(piece, span.style.fontSize) +
            span.style.letterSpacing * piece.length;
        }
      }
    ops.push(beginText(), ...body, endText());
    return true;
  }

  private async font(family: string, weight: number, italic: boolean): Promise<PDFFont> {
    const key = `${family}|${weight}|${italic}`;
    const known = this.fonts.get(key);
    if (known) return known;
    const bytes = this.options.fontOf?.(family, weight, italic);
    let font: PDFFont;
    try {
      font = bytes
        ? await this.pdf.embedFont(bytes, { subset: true })
        : await this.pdf.embedFont(
            weight >= 600
              ? italic
                ? StandardFonts.HelveticaBoldOblique
                : StandardFonts.HelveticaBold
              : italic
                ? StandardFonts.HelveticaOblique
                : StandardFonts.Helvetica,
          );
    } catch {
      font = await this.pdf.embedFont(StandardFonts.Helvetica);
    }
    this.fonts.set(key, font);
    return font;
  }

  /**
   * Las líneas del texto y, aparte, las viñetas y números de las listas (ADR 0069): cada una
   * como una línea de un texto propio, con el estilo del tramo del ítem.
   */
  private lines(
    text: SceneText,
    characters: string,
  ): { start: number; end: number; baseline: number; left: number }[] {
    return this.layoutLines(text, characters).lines;
  }

  private markerTexts(
    text: SceneText,
    characters: string,
  ): {
    text: SceneText;
    characters: string;
    line: { start: number; end: number; baseline: number; left: number };
  }[] {
    return this.layoutLines(text, characters).markers.flatMap((marker) => {
      const span = text.spans[marker.span];
      if (!span) return [];
      return [
        {
          text: { ...text, spans: [{ ...span, text: marker.text }] },
          characters: marker.text,
          line: { start: 0, end: marker.text.length, baseline: marker.baseline, left: marker.left },
        },
      ];
    });
  }

  private layoutLines(
    text: SceneText,
    characters: string,
  ): {
    lines: { start: number; end: number; baseline: number; left: number }[];
    markers: { text: string; left: number; baseline: number; span: number }[];
  } {
    if (this.options.text) {
      const geometry = this.options.text.geometry(text, characters);
      try {
        return {
          lines: geometry.lines.map((line) => ({
            start: line.start,
            end: line.end,
            baseline: line.baseline,
            left: line.left,
          })),
          markers: [...geometry.markers],
        };
      } finally {
        geometry.dispose();
      }
    }
    return { lines: this.approximateLines(text, characters), markers: [] };
  }

  /** Sin motor: una línea por salto, con el alto aproximado de la fuente. */
  private approximateLines(
    text: SceneText,
    characters: string,
  ): { start: number; end: number; baseline: number; left: number }[] {
    const size = text.spans[0]?.style.fontSize ?? 16;
    const height = text.spans[0]?.style.lineHeight ?? size * 1.2;
    let start = 0;
    return characters.split('\n').map((part, i) => {
      const line = { start, end: start + part.length, baseline: height * i + size, left: 0 };
      start += part.length + 1;
      return line;
    });
  }
}
