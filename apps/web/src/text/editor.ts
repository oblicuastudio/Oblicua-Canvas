import {
  applyToPoint,
  createSticky,
  deleteNodes,
  invert,
  type ListKind,
  type NodeId,
  paragraphsTouching,
  type Rect,
  replaceText,
  type Session,
  setParagraphList,
  setTextRangeStyle,
  stickyParts,
  stylesInRange,
  type Vec2,
} from '@oblicua-canvas/core';
import type { NodePropsOf, TextStyleOverride } from '@oblicua-canvas/format';
import type { Scene, TextGeometry } from '@oblicua-canvas/renderer';
import type { RenderEngine } from '../canvas/engine';
import { diffText } from './diff';
import { useTextEditStore } from './edit-store';

/** Dónde queda el cursor al empezar a editar. */

/** Id del campo "Vínculo" del panel de texto (Ctrl/⌘+K lo enfoca). */
export const TEXT_LINK_FIELD = 'text-link-field';
export type EditPlacement =
  | { readonly kind: 'all' }
  | { readonly kind: 'end' }
  | { readonly kind: 'point'; readonly point: Vec2 };

/** Lo que el editor necesita del lienzo. */
export interface TextEditorHost {
  readonly session: Session;
  readonly scene: Scene;
  readonly engine: RenderEngine;
  /** Contenedor del lienzo: ahí vive el campo oculto. */
  readonly container: HTMLElement;
  /** Punto de la página en píxeles CSS, relativos al contenedor. */
  toScreen(point: Vec2): Vec2;
  /** Nombre accesible del campo ("Editar el texto «Título»"). */
  ariaLabel(name: string): string;
  /** Algo de lo que se dibuja cambió (cursor, selección). */
  changed(): void;
}

/** Lo que el editor quiere dibujar encima, en coordenadas de la página. */
export interface TextEditView {
  /** Rectángulos de la selección (cada uno, cuatro esquinas). */
  readonly selection: readonly (readonly Vec2[])[];
  /** El cursor, si se ve en este momento (parpadea). */
  readonly caret: readonly [Vec2, Vec2] | undefined;
  /** Subrayado de lo que se está componiendo con un IME. */
  readonly composition: readonly (readonly [Vec2, Vec2])[];
}

const BLINK_MS = 530;

/**
 * Edición de texto en el lienzo (ADR 0024). Un `<textarea>` oculto recibe el teclado, la
 * composición con IME (acentos, japonés, chino) y el portapapeles en todos los navegadores:
 * su contenido es el del texto, y cada cambio se traduce en un comando `replaceText`. El
 * cursor y la selección se dibujan con las posiciones de SkParagraph. Lo que el campo hace
 * distinto del lienzo (arriba, abajo, Inicio y Fin según el corte de líneas) lo resuelve el
 * editor con la geometría del texto.
 */
export class TextEditor {
  private readonly host: TextEditorHost;
  private readonly input: HTMLTextAreaElement;
  private readonly cleanups: (() => void)[] = [];
  private id: NodeId | undefined;
  /** Lo que el campo y el documento tienen en común (lo último sincronizado). */
  private mirror = '';
  private anchor = 0;
  private focusIndex = 0;
  private typingStyle: TextStyleOverride = {};
  /** Escribir seguido es un solo paso; mover el cursor empieza otro. */
  private segment = 0;
  private composing: { start: number } | undefined;
  private goalX: number | undefined;
  private dragging: { anchor: number } | undefined;
  private geometryCache: { item: unknown; geometry: TextGeometry } | undefined;
  private caretOn = true;
  private blink: ReturnType<typeof setInterval> | undefined;
  private applying = false;

  constructor(host: TextEditorHost) {
    this.host = host;
    const input = document.createElement('textarea');
    input.className = 'text-editor__input';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.spellcheck = false;
    input.tabIndex = -1;
    input.hidden = true;
    host.container.append(input);
    this.input = input;
    this.cleanups.push(() => input.remove());

    this.listen(input, 'input', () => this.onInput());
    this.listen(input, 'keydown', (event) => this.onKeyDown(event as KeyboardEvent));
    this.listen(input, 'compositionstart', () => {
      this.composing = { start: Math.min(input.selectionStart, input.selectionEnd) };
    });
    this.listen(input, 'compositionend', () => {
      this.composing = undefined;
      this.onInput();
      this.syncSelection(false);
    });
    for (const type of ['select', 'keyup', 'focus', 'blur']) {
      this.listen(input, type, () => this.syncSelection(type === 'keyup'));
    }
    this.listen(document, 'selectionchange', () => {
      if (document.activeElement === input) this.syncSelection(true);
    });
    this.cleanups.push(
      host.session.onChange(() => this.onDocumentChange()),
      host.session.onSelectionChange((selection) => {
        if (this.id !== undefined && (selection.length !== 1 || selection[0] !== this.id)) {
          this.end();
        }
      }),
    );
  }

  /** Texto que se está editando. */
  get active(): NodeId | undefined {
    return this.id;
  }

  // ── Empezar y terminar ───────────────────────────────────────────────────────

  begin(id: NodeId, placement: EditPlacement): void {
    const node = this.node(id);
    if (!node) return;
    if (this.id !== undefined && this.id !== id) this.end();
    this.id = id;
    this.segment++;
    this.typingStyle = {};
    this.mirror = node.characters;
    this.input.hidden = false;
    this.input.value = node.characters;
    this.input.setAttribute('aria-label', this.host.ariaLabel(node.name || node.characters));
    this.host.session.select([id]);
    const length = node.characters.length;
    if (placement.kind === 'all') this.setSelection(0, length);
    else if (placement.kind === 'end') this.setSelection(length, length);
    else {
      const index = this.indexAtPage(placement.point) ?? length;
      this.setSelection(index, index);
    }
    this.input.focus({ preventScroll: true });
    this.startBlink();
    useTextEditStore.getState().setApply((patch) => this.applyStyle(patch));
    this.publish();
  }

  /** Termina la edición. Un texto que quedó vacío se borra, como en Figma. */
  end(): void {
    const id = this.id;
    if (id === undefined) return;
    this.id = undefined;
    this.composing = undefined;
    this.dragging = undefined;
    this.stopBlink();
    this.dropGeometry();
    const hadFocus = document.activeElement === this.input;
    this.input.hidden = true;
    this.input.value = '';
    useTextEditStore.getState().set(undefined);
    useTextEditStore.getState().setApply(undefined);
    const node = this.node(id);
    const session = this.host.session;
    // El texto de una nota adhesiva o de una forma con texto es parte de ella: no se borra y
    // queda elegida la nota o la forma.
    const parent = session.doc.has(id) ? session.doc.parentOf(id) : undefined;
    const parentType = parent === undefined ? undefined : session.doc.typeOf(parent);
    const inBoardPiece = parentType === 'sticky' || parentType === 'shapeWithText';
    if (inBoardPiece && parent !== undefined) session.select([parent]);
    else if (parentType === 'connector' && parent !== undefined) {
      // El texto de un conector: si quedó vacío se borra, y queda elegido el conector.
      if (node && node.characters.length === 0 && !session.gestureActive) {
        session.execute(deleteNodes, { ids: [id] });
      }
      session.select([parent]);
    } else if (node && node.characters.length === 0 && !session.gestureActive) {
      session.execute(deleteNodes, { ids: [id] });
    }
    if (hadFocus) this.host.container.focus({ preventScroll: true });
    this.host.changed();
  }

  dispose(): void {
    this.end();
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
  }

  // ── Puntero ──────────────────────────────────────────────────────────────────

  /**
   * Un clic mientras se edita. Si cae en el texto, ubica el cursor (dos clics: la palabra;
   * tres: el párrafo; con Mayús: extiende) y devuelve `true`. Si no, `false`: quien llama
   * termina la edición y trata el clic como siempre.
   */
  pointerDown(point: Vec2, shift: boolean, clicks: number): boolean {
    const id = this.id;
    if (id === undefined || !this.contains(point)) return false;
    const index = this.indexAtPage(point);
    if (index === undefined) return false;
    const characters = this.mirror;
    this.segment++;
    this.typingStyle = {};
    this.goalX = undefined;
    if (clicks >= 3) {
      const range = this.host.engine.module.paragraphAt(characters, index);
      this.setSelection(range.start, range.end);
    } else if (clicks === 2) {
      const range = this.host.engine.module.wordAt(characters, index);
      this.setSelection(range.start, range.end);
    } else if (shift) {
      this.setSelection(this.anchor, index);
    } else {
      this.setSelection(index, index);
    }
    this.dragging = { anchor: clicks === 1 && shift ? this.anchor : this.anchor };
    this.input.focus({ preventScroll: true });
    this.publish();
    return true;
  }

  pointerMove(point: Vec2): boolean {
    if (!this.dragging) return false;
    const index = this.indexAtPage(point);
    if (index !== undefined) {
      this.setSelection(this.dragging.anchor, index);
      this.publish();
    }
    return true;
  }

  pointerUp(): boolean {
    if (!this.dragging) return false;
    this.dragging = undefined;
    return true;
  }

  // ── Lo que se dibuja ─────────────────────────────────────────────────────────

  view(): TextEditView | undefined {
    const id = this.id;
    const geometry = this.geometry();
    if (id === undefined || !geometry) return undefined;
    const world = this.host.session.doc.worldTransform(id);
    const toPage = (point: Vec2) => applyToPoint(world, point);
    const corners = (rect: Rect) => [
      toPage({ x: rect.x, y: rect.y }),
      toPage({ x: rect.x + rect.width, y: rect.y }),
      toPage({ x: rect.x + rect.width, y: rect.y + rect.height }),
      toPage({ x: rect.x, y: rect.y + rect.height }),
    ];
    const start = Math.min(this.anchor, this.focusIndex);
    const end = Math.max(this.anchor, this.focusIndex);
    const focused = document.activeElement === this.input;
    let caret: [Vec2, Vec2] | undefined;
    if (start === end && focused && this.caretOn) {
      const position = geometry.caret(this.focusIndex);
      caret = [
        toPage({ x: position.x, y: position.top }),
        toPage({ x: position.x, y: position.bottom }),
      ];
    }
    const composition: [Vec2, Vec2][] = [];
    if (this.composing) {
      for (const rect of geometry.selectionRects(this.composing.start, this.focusIndex)) {
        composition.push([
          toPage({ x: rect.x, y: rect.y + rect.height }),
          toPage({ x: rect.x + rect.width, y: rect.y + rect.height }),
        ]);
      }
    }
    return {
      selection: this.composing ? [] : geometry.selectionRects(start, end).map(corners),
      caret,
      composition,
    };
  }

  // ── Estilo ───────────────────────────────────────────────────────────────────

  /**
   * Estilo para lo seleccionado. Con el cursor quieto, queda para lo próximo que se escriba
   * (como en Figma). Una fuente nueva se descarga antes de aplicarla.
   */
  async applyStyle(patch: TextStyleOverride): Promise<void> {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!id || !node) return;
    const start = Math.min(this.anchor, this.focusIndex);
    const end = Math.max(this.anchor, this.focusIndex);
    const fonts = this.host.engine.fonts;
    if (patch.fontFamily || patch.fontWeight || patch.fontStyle) {
      const current = stylesInRange(node, start, end)[0];
      await fonts.ensure(
        patch.fontFamily ?? current?.fontFamily ?? node.style.fontFamily,
        patch.fontWeight ?? current?.fontWeight ?? node.style.fontWeight,
        (patch.fontStyle ?? current?.fontStyle ?? node.style.fontStyle) === 'italic',
        node.characters.slice(start, end) || 'a',
      );
    }
    if (this.id !== id) return;
    if (start === end) {
      this.typingStyle = { ...this.typingStyle, ...patch };
      this.publish();
      return;
    }
    const session = this.host.session;
    if (session.gestureActive) return;
    this.applying = true;
    try {
      session.execute(setTextRangeStyle, { id, start, end, patch });
    } finally {
      this.applying = false;
    }
    this.publish();
  }

  // ── Internos ─────────────────────────────────────────────────────────────────

  private node(id: NodeId): NodePropsOf<'text'> | undefined {
    const node = this.host.session.doc.get(id);
    return node?.type === 'text' ? node : undefined;
  }

  private onInput(): void {
    const id = this.id;
    if (id === undefined) return;
    const value = this.input.value;
    const change = diffText(this.mirror, value, this.input.selectionEnd);
    if (!change) return;
    const session = this.host.session;
    if (session.gestureActive) {
      this.input.value = this.mirror;
      return;
    }
    const inserting = change.text.length > 0;
    const style =
      inserting && Object.keys(this.typingStyle).length > 0 ? this.typingStyle : undefined;
    this.applying = true;
    try {
      session.execute(replaceText, {
        id,
        start: change.start,
        end: change.end,
        text: change.text,
        ...(style ? { style: { ...this.inheritedStyle(change.start), ...style } } : {}),
        mergeKey: `text.type:${id}:${this.segment}`,
      });
    } finally {
      this.applying = false;
    }
    this.mirror = this.node(id)?.characters ?? value;
    if (this.mirror !== value) {
      // El documento no aceptó el cambio tal cual: el campo vuelve a lo que hay.
      this.input.value = this.mirror;
    }
    if (style && !this.composing) this.typingStyle = {};
    this.anchor = this.input.selectionStart;
    this.focusIndex = this.input.selectionEnd;
    this.goalX = undefined;
    if (change.text.includes(' ') && !this.composing) {
      this.autoList(change.start, change.start + change.text.length);
    }
    this.publish();
  }

  /** Estilo del carácter anterior (lo que heredaría lo escrito). */
  private inheritedStyle(index: number): TextStyleOverride {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!node) return {};
    const run = node.styleRuns.find((r) => index - 1 >= r.start && index - 1 < r.end);
    return run?.style ?? {};
  }

  private onKeyDown(event: KeyboardEvent): void {
    const id = this.id;
    if (id === undefined || event.isComposing) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const session = this.host.session;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.end();
      return;
    }
    if (mod && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (session.gestureActive) return;
      if (key === 'y' || event.shiftKey) session.redo();
      else session.undo();
      this.segment++;
      return;
    }
    if (mod && !event.altKey && !event.shiftKey && (key === 'b' || key === 'i' || key === 'u')) {
      event.preventDefault();
      void this.toggle(key);
      return;
    }
    // Ctrl/⌘+Enter en una nota adhesiva: otra nota al lado, lista para escribir (FigJam).
    if (mod && event.key === 'Enter' && !event.altKey) {
      const parent = session.doc.parentOf(id);
      if (
        parent !== undefined &&
        session.doc.typeOf(parent) === 'sticky' &&
        !session.gestureActive
      ) {
        event.preventDefault();
        const note = session.doc.require(parent) as NodePropsOf<'sticky'>;
        this.end();
        const next = session.execute(createSticky, {
          parent: session.doc.parentOf(parent) ?? session.currentPage,
          x: note.transform[4] + note.size.width + 24,
          y: note.transform[5],
          width: note.size.width,
          color: note.color,
          author: note.author,
        });
        const parts = stickyParts(session.doc, next);
        if (parts) this.begin(parts.content, { kind: 'end' });
        return;
      }
    }
    // Ctrl/⌘+K: vínculo de lo seleccionado, como en Figma (el campo del panel de texto).
    if (mod && !event.altKey && !event.shiftKey && key === 'k') {
      event.preventDefault();
      document.getElementById(TEXT_LINK_FIELD)?.focus();
      return;
    }
    // Listas (ADR 0069): Ctrl/⌘+Mayús+8 viñetas y +7 numerada, como en Figma.
    if (
      mod &&
      event.shiftKey &&
      !event.altKey &&
      (event.code === 'Digit8' || event.code === 'Digit7')
    ) {
      event.preventDefault();
      this.toggleList(event.code === 'Digit8' ? 'bullet' : 'ordered');
      return;
    }
    if (event.key === 'Tab' && !mod && !event.altKey) {
      event.preventDefault();
      // En una lista, Tab y Mayús+Tab cambian el nivel; si no, Tab escribe una tabulación.
      if (this.inList()) {
        this.changeIndent(event.shiftKey ? -1 : 1);
        return;
      }
      if (event.shiftKey) return;
      this.input.setRangeText('\t', this.input.selectionStart, this.input.selectionEnd, 'end');
      this.onInput();
      return;
    }
    // Enter en un ítem vacío sale de la lista (o sube un nivel), como en cualquier editor.
    if (event.key === 'Enter' && !mod && !event.shiftKey && !event.altKey) {
      const paragraph = this.collapsedParagraph();
      if (paragraph && paragraph.list !== 'none' && paragraph.start === paragraph.end) {
        event.preventDefault();
        if (paragraph.indent > 0) this.changeIndent(-1);
        else this.setList('none');
        return;
      }
    }
    // Backspace al principio de un ítem le saca la lista (el texto queda).
    if (event.key === 'Backspace' && !mod && !event.altKey) {
      const paragraph = this.collapsedParagraph();
      if (paragraph && paragraph.list !== 'none' && this.focusIndex === paragraph.start) {
        event.preventDefault();
        this.setList('none');
        return;
      }
    }
    const vertical = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (vertical !== 0 && !mod && !event.altKey) {
      event.preventDefault();
      const geometry = this.geometry();
      if (!geometry) return;
      this.goalX ??= geometry.caret(this.focusIndex).x;
      const next = geometry.verticalMove(this.focusIndex, vertical as -1 | 1, this.goalX);
      this.moveTo(next, event.shiftKey);
      return;
    }
    if ((event.key === 'Home' || event.key === 'End') && !mod) {
      event.preventDefault();
      const geometry = this.geometry();
      if (!geometry) return;
      const line = geometry.lines[geometry.lineIndexOf(this.focusIndex)];
      if (!line) return;
      this.goalX = undefined;
      this.moveTo(event.key === 'Home' ? line.start : line.end, event.shiftKey);
      return;
    }
    this.goalX = undefined;
  }

  // ── Listas (ADR 0069) ────────────────────────────────────────────────────────

  private selection(): { start: number; end: number } {
    return {
      start: Math.min(this.anchor, this.focusIndex),
      end: Math.max(this.anchor, this.focusIndex),
    };
  }

  /** El párrafo del cursor, si no hay nada seleccionado. */
  private collapsedParagraph() {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!node || this.anchor !== this.focusIndex) return undefined;
    return paragraphsTouching(node, this.focusIndex, this.focusIndex)[0];
  }

  private inList(): boolean {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!node) return false;
    const { start, end } = this.selection();
    return paragraphsTouching(node, start, end).some((paragraph) => paragraph.list !== 'none');
  }

  /** Pone o saca la lista: si todos los párrafos tocados ya la tienen, se saca. */
  toggleList(kind: ListKind): void {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!node) return;
    const { start, end } = this.selection();
    const all = paragraphsTouching(node, start, end).every((paragraph) => paragraph.list === kind);
    this.setList(all ? 'none' : kind);
  }

  private setList(list: ListKind): void {
    this.runParagraphCommand({ list });
  }

  private changeIndent(by: number): void {
    this.runParagraphCommand({ indentBy: by });
  }

  private runParagraphCommand(change: { list?: ListKind; indentBy?: number }): void {
    const id = this.id;
    const session = this.host.session;
    if (id === undefined || session.gestureActive) return;
    const { start, end } = this.selection();
    this.applying = true;
    try {
      session.execute(setParagraphList, { id, start, end, ...change });
    } finally {
      this.applying = false;
    }
    this.segment++;
    this.publish();
  }

  /**
   * Escribir "- ", "* " o "1. " al principio de un párrafo sin lista empieza una lista (como en
   * Figma): esos caracteres se borran y el párrafo pasa a ser un ítem.
   */
  private autoList(insertedFrom: number, insertedTo: number): void {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!node || id === undefined || this.anchor !== this.focusIndex) return;
    const paragraph = paragraphsTouching(node, this.focusIndex, this.focusIndex)[0];
    if (!paragraph || paragraph.list !== 'none') return;
    const match = /^([-*•]|1[.)]) /.exec(node.characters.slice(paragraph.start, paragraph.end));
    if (!match) return;
    // Solo si lo recién escrito incluye el espacio que cierra la marca.
    const space = paragraph.start + match[0].length - 1;
    if (space < insertedFrom || space >= insertedTo) return;
    const kind: ListKind = match[1]?.startsWith('1') ? 'ordered' : 'bullet';
    const session = this.host.session;
    this.applying = true;
    try {
      session.execute(replaceText, {
        id,
        start: paragraph.start,
        end: paragraph.start + match[0].length,
        text: '',
      });
      session.execute(setParagraphList, {
        id,
        start: paragraph.start,
        end: paragraph.start,
        list: kind,
      });
    } finally {
      this.applying = false;
    }
    const caret = Math.max(paragraph.start, this.focusIndex - match[0].length);
    this.mirror = this.node(id)?.characters ?? this.mirror;
    this.input.value = this.mirror;
    this.input.setSelectionRange(caret, caret);
    this.anchor = caret;
    this.focusIndex = caret;
    this.segment++;
  }

  /** Negrita, cursiva o subrayado de lo seleccionado (Ctrl/⌘ + B, I o U). */
  private async toggle(key: 'b' | 'i' | 'u'): Promise<void> {
    const id = this.id;
    const node = id === undefined ? undefined : this.node(id);
    if (!node) return;
    const start = Math.min(this.anchor, this.focusIndex);
    const end = Math.max(this.anchor, this.focusIndex);
    const styles = stylesInRange(node, start, end).map((style) => ({
      ...style,
      ...this.typingStyle,
    }));
    if (key === 'b') {
      const bold = styles.every((style) => (style.fontWeight ?? 400) >= 600);
      await this.applyStyle({ fontWeight: bold ? 400 : 700 });
    } else if (key === 'i') {
      const italic = styles.every((style) => style.fontStyle === 'italic');
      await this.applyStyle({ fontStyle: italic ? 'normal' : 'italic' });
    } else {
      const underline = styles.every((style) => style.textDecoration === 'underline');
      await this.applyStyle({ textDecoration: underline ? 'none' : 'underline' });
    }
  }

  private moveTo(index: number, extend: boolean): void {
    this.setSelection(extend ? this.anchor : index, index);
    this.segment++;
    this.typingStyle = {};
    this.publish();
  }

  private setSelection(anchor: number, focus: number): void {
    const length = this.input.value.length;
    this.anchor = clamp(anchor, 0, length);
    this.focusIndex = clamp(focus, 0, length);
    const start = Math.min(this.anchor, this.focusIndex);
    const end = Math.max(this.anchor, this.focusIndex);
    this.input.setSelectionRange(
      start,
      end,
      this.focusIndex < this.anchor ? 'backward' : 'forward',
    );
    this.placeInput();
  }

  /** Lee la selección del campo (flechas, Ctrl+A, lo que hizo el navegador). */
  private syncSelection(fromKeys: boolean): void {
    if (this.id === undefined || this.dragging) return;
    const { selectionStart, selectionEnd, selectionDirection } = this.input;
    const backward = selectionDirection === 'backward';
    const anchor = backward ? selectionEnd : selectionStart;
    const focus = backward ? selectionStart : selectionEnd;
    if (anchor === this.anchor && focus === this.focusIndex) {
      this.host.changed();
      return;
    }
    this.anchor = anchor;
    this.focusIndex = focus;
    if (fromKeys && !this.composing) {
      this.segment++;
      this.typingStyle = {};
    }
    this.placeInput();
    this.publish();
  }

  private onDocumentChange(): void {
    const id = this.id;
    if (id === undefined) return;
    const node = this.node(id);
    if (!node) {
      this.end();
      return;
    }
    if (!this.applying && !this.composing && node.characters !== this.mirror) {
      // Deshacer, rehacer u otra persona cambiaron el texto.
      this.mirror = node.characters;
      this.input.value = node.characters;
      this.setSelection(this.anchor, this.focusIndex);
    }
    this.dropGeometry();
    this.publish();
  }

  /** Avisa el estado nuevo (al panel y al lienzo) y reinicia el parpadeo. */
  private publish(): void {
    const id = this.id;
    if (id === undefined) return;
    useTextEditStore.getState().set({
      id,
      start: Math.min(this.anchor, this.focusIndex),
      end: Math.max(this.anchor, this.focusIndex),
      typingStyle: this.typingStyle,
    });
    this.caretOn = true;
    this.startBlink();
    this.host.changed();
  }

  /**
   * Ubica el campo oculto sobre el cursor: así la ventana de candidatos del IME aparece al
   * lado de lo que se escribe.
   */
  private placeInput(): void {
    const id = this.id;
    const geometry = this.geometry();
    if (id === undefined || !geometry) return;
    const caret = geometry.caret(this.focusIndex);
    const world = this.host.session.doc.worldTransform(id);
    const top = this.host.toScreen(applyToPoint(world, { x: caret.x, y: caret.top }));
    const bottom = this.host.toScreen(applyToPoint(world, { x: caret.x, y: caret.bottom }));
    this.input.style.left = `${top.x}px`;
    this.input.style.top = `${top.y}px`;
    this.input.style.height = `${Math.max(1, bottom.y - top.y)}px`;
  }

  private geometry(): TextGeometry | undefined {
    const id = this.id;
    const item = id === undefined ? undefined : this.host.scene.get(id);
    if (!item?.text) return undefined;
    if (this.geometryCache?.item === item) return this.geometryCache.geometry;
    this.dropGeometry();
    const geometry = this.host.engine.text.geometry(item.text, this.mirror);
    this.geometryCache = { item, geometry };
    return geometry;
  }

  private dropGeometry(): void {
    this.geometryCache?.geometry.dispose();
    this.geometryCache = undefined;
  }

  private indexAtPage(point: Vec2): number | undefined {
    const id = this.id;
    const geometry = this.geometry();
    if (id === undefined || !geometry) return undefined;
    const toLocal = invert(this.host.session.doc.worldTransform(id));
    if (!toLocal) return undefined;
    return geometry.indexAt(applyToPoint(toLocal, point));
  }

  /** ¿El punto cae sobre el texto que se edita (su caja o lo que dibuja)? */
  private contains(point: Vec2): boolean {
    const id = this.id;
    const item = id === undefined ? undefined : this.host.scene.get(id);
    if (!item?.text) return false;
    const toLocal = invert(item.worldTransform);
    if (!toLocal) return false;
    const local = applyToPoint(toLocal, point);
    const extent = this.host.engine.text.extent(item.text);
    const slack = 4;
    return (
      local.x >= Math.min(0, extent.x) - slack &&
      local.x <= Math.max(item.text.width, extent.x + extent.width) + slack &&
      local.y >= Math.min(0, extent.y) - slack &&
      local.y <= Math.max(item.text.height, extent.y + extent.height) + slack
    );
  }

  private startBlink(): void {
    this.stopBlink();
    this.blink = setInterval(() => {
      this.caretOn = !this.caretOn;
      this.host.changed();
    }, BLINK_MS);
  }

  private stopBlink(): void {
    if (this.blink !== undefined) clearInterval(this.blink);
    this.blink = undefined;
    this.caretOn = true;
  }

  private listen(target: EventTarget, type: string, listener: (event: Event) => void): void {
    target.addEventListener(type, listener);
    this.cleanups.push(() => target.removeEventListener(type, listener));
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
