import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  type CharacterStyle,
  type ListKind,
  ModelError,
  type NodeId,
  OVERRIDE_KEYS,
  paragraphLists,
  paragraphsTouching,
  type Session,
  setParagraphList,
  setTextStyle,
  stylesInRange,
  updateNodes,
} from '@oblicua-canvas/core';
import {
  jsonEqual,
  type NodePropsOf,
  type TextStyle,
  type TextStyleOverride,
} from '@oblicua-canvas/format';
import { Select } from '@oblicua-canvas/ui';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Baseline,
  CaseLower,
  CaseSensitive,
  CaseUpper,
  FoldVertical,
  IndentDecrease,
  IndentIncrease,
  List,
  ListOrdered,
  type LucideIcon,
  Minus,
  MoveHorizontal,
  MoveVertical,
  Pilcrow,
  Square,
  Strikethrough,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  TriangleAlert,
  Underline,
  UnfoldVertical,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button, Group, ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { usePanelTextEditing } from '../../document';
import { useFonts } from '../../fonts/react';
import type { FontService } from '../../fonts/service';
import { WEIGHT_NAMES } from '../../fonts/sources';
import { useTextEditStore } from '../../text/edit-store';
import { TEXT_LINK_FIELD } from '../../text/editor';
import { CommitTextField } from './CommitTextField';
import { FontPicker } from './FontPicker';
import { NumberField } from './NumberField';
import { appliedStyleId, StyleMenu, StyleRow } from './StylePicker';
import {
  formatLetterSpacing,
  formatLineHeight,
  parseLetterSpacing,
  parseLineHeight,
} from './text-values';
import { commonValue, MIXED, type Mixed } from './values';

type TextNode = NodePropsOf<'text'>;

/**
 * Sección de texto del panel de propiedades: fuente, estilo, tamaño, interlineado, espaciado,
 * alineación, decoración, mayúsculas y tamaño automático. Con varios textos muestra "Mixto"
 * donde difieren. Cambiar de fuente espera a que se descargue: así el tamaño automático se
 * mide con la fuente real.
 */
export function TextSection({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const fonts = useFonts();
  const editing = usePanelTextEditing(session);
  const applyStyle = useTextEditStore((state) => state.applyStyle);
  const texts = ids
    .map((id) => session.doc.get(id))
    .filter((node): node is TextNode => node?.type === 'text');
  if (texts.length === 0) return null;
  const textIds = texts.map((node) => node.id);

  // Estilos de los caracteres: los de lo seleccionado si se está editando, o de todo el texto.
  const editingThis = editing !== undefined && textIds.length === 1 && textIds[0] === editing.id;
  const characterStyles: CharacterStyle[] = texts.flatMap((node) =>
    editingThis && editing
      ? stylesInRange(node, editing.start, editing.end).map((s) =>
          editing.start === editing.end ? ({ ...s, ...editing.typingStyle } as CharacterStyle) : s,
        )
      : stylesInRange(node, 0, node.characters.length),
  );
  const style = <T,>(read: (style: CharacterStyle) => T) => commonOf(characterStyles, read);
  const paragraph = <T,>(read: (style: TextStyle) => T) =>
    commonValue(session.doc, textIds, (node) =>
      node.type === 'text' ? read(node.style) : undefined,
    );
  const family = style((s) => s.fontFamily);
  const weight = style((s) => s.fontWeight);
  const italic = style((s) => s.fontStyle === 'italic');
  const fontSize = style((s) => s.fontSize);
  const lineHeight = style((s) => s.lineHeight);
  const letterSpacing = style((s) => s.letterSpacing);
  const textAlign = paragraph((s) => s.textAlign);
  const verticalAlign = paragraph((s) => s.verticalAlign);
  const decoration = style((s) => s.textDecoration);
  const textCase = style((s) => s.textCase);
  const link = style((s) => s.link ?? '');
  // Listas (ADR 0069): las de los párrafos tocados si se está editando, o las de todos.
  const paragraphs = texts.flatMap((node) =>
    editingThis && editing
      ? paragraphsTouching(node, editing.start, editing.end)
      : paragraphLists(node),
  );
  const list = commonOf(paragraphs, (paragraph) => paragraph.list);
  const indented = paragraphs.some((paragraph) => paragraph.indent > 0);
  const changeParagraphs = (change: { list?: ListKind; indentBy?: number }) => {
    if (session.gestureActive) return;
    for (const node of texts) {
      const range =
        editingThis && editing
          ? { start: editing.start, end: editing.end }
          : { start: 0, end: node.characters.length };
      session.execute(setParagraphList, { id: node.id, ...range, ...change });
    }
  };
  const autoResize = commonValue(session.doc, textIds, (node) =>
    node.type === 'text' ? node.autoResize : undefined,
  );

  /**
   * Cambia campos del estilo de cada texto (conserva el resto, que puede ser distinto). Si se
   * está editando, los de carácter van a lo seleccionado (o a lo próximo que se escriba).
   */
  const setStyle = (patch: Partial<TextStyle>, mergeKey?: string) => {
    if (session.gestureActive) return;
    if (editingThis && applyStyle && Object.keys(patch).every((key) => isOverrideKey(key))) {
      void applyStyle(patch as TextStyleOverride);
      return;
    }
    try {
      session.execute(setTextStyle, {
        ids: textIds,
        patch,
        ...(mergeKey ? { mergeKey } : {}),
      });
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
    }
  };

  /** Fuente o estilo nuevos: primero se cargan, después se aplican. */
  const setFont = async (
    patch: Partial<Pick<TextStyle, 'fontFamily' | 'fontWeight' | 'fontStyle'>>,
  ) => {
    if (editingThis && applyStyle) {
      // El editor carga la fuente antes de aplicarla.
      await applyStyle(patch);
      return;
    }
    if (fonts) {
      await Promise.all(
        texts.map((node) =>
          fonts.ensure(
            patch.fontFamily ?? node.style.fontFamily,
            patch.fontWeight ?? node.style.fontWeight,
            (patch.fontStyle ?? node.style.fontStyle) === 'italic',
            node.characters,
          ),
        ),
      );
    }
    setStyle(patch);
  };

  const textStyleId = appliedStyleId(session, textIds, 'text');
  const missing = family !== MIXED && family !== undefined && fonts?.isMissing(family) === true;

  return (
    <section className="prop-section" aria-label={t`Texto`}>
      <header className="prop-section__header">
        <h3 className="prop-section__title">{t`Texto`}</h3>
        <StyleMenu session={session} ids={textIds} kind="text" label={t`Estilos de texto`} />
      </header>
      {textStyleId !== undefined ? (
        <StyleRow session={session} ids={textIds} kind="text" styleId={textStyleId} />
      ) : null}
      <div className="text-props">
        <FontPicker
          value={family === MIXED ? null : (family ?? null)}
          fonts={fonts}
          onChange={(next) => {
            const styles = fonts?.stylesOf(next) ?? [];
            const wanted = weight === MIXED || weight === undefined ? 400 : weight;
            const wantItalic = italic === true;
            const best = closestStyle(styles, wanted, wantItalic);
            void setFont({
              fontFamily: next,
              ...(best
                ? { fontWeight: best.weight, fontStyle: best.italic ? 'italic' : 'normal' }
                : {}),
            });
          }}
        />
        {missing ? (
          <p className="text-props__missing" role="status">
            <TriangleAlert aria-hidden="true" className="text-props__icon" />
            {t`Fuente no disponible: se muestra con otra.`}
          </p>
        ) : null}
        <div className="prop-grid">
          <StyleSelect
            fonts={fonts}
            family={family === MIXED ? undefined : family}
            weight={weight}
            italic={italic}
            onChange={(next) =>
              void setFont({
                fontWeight: next.weight,
                fontStyle: next.italic ? 'italic' : 'normal',
              })
            }
          />
          <NumberField
            label={t`Tamaño de la fuente`}
            prefix={<Baseline aria-hidden="true" />}
            value={typeof fontSize === 'number' ? fontSize : null}
            mixedLabel={t`Mixto`}
            minValue={1}
            maxValue={1000}
            onChange={(next) => setStyle({ fontSize: next }, 'font-size')}
          />
          <UnitField
            label={t`Interlineado`}
            prefix={<UnfoldVertical aria-hidden="true" />}
            value={lineHeight === MIXED ? null : lineHeight ? formatLineHeight(lineHeight) : ''}
            mixedLabel={t`Mixto`}
            autoLabel={t`Auto`}
            parse={(raw) => parseLineHeight(raw)}
            onChange={(next) => setStyle({ lineHeight: next })}
          />
          <UnitField
            label={t`Espaciado entre letras`}
            prefix={<MoveHorizontal aria-hidden="true" />}
            value={
              letterSpacing === MIXED
                ? null
                : letterSpacing
                  ? formatLetterSpacing(letterSpacing)
                  : ''
            }
            mixedLabel={t`Mixto`}
            parse={(raw) => parseLetterSpacing(raw)}
            onChange={(next) => setStyle({ letterSpacing: next })}
          />
        </div>
        <div className="text-props__row">
          <Toggles
            label={t`Alineación horizontal`}
            value={textAlign}
            onChange={(next) => setStyle({ textAlign: next })}
            options={[
              { id: 'left', label: msg`Alinear el texto a la izquierda`, Icon: TextAlignStart },
              { id: 'center', label: msg`Centrar el texto`, Icon: TextAlignCenter },
              { id: 'right', label: msg`Alinear el texto a la derecha`, Icon: TextAlignEnd },
              { id: 'justify', label: msg`Justificar el texto`, Icon: TextAlignJustify },
            ]}
          />
          <Toggles
            label={t`Alineación vertical`}
            value={verticalAlign}
            onChange={(next) => setStyle({ verticalAlign: next })}
            options={[
              { id: 'top', label: msg`Texto arriba`, Icon: ArrowUpToLine },
              { id: 'center', label: msg`Texto en el medio`, Icon: FoldVertical },
              { id: 'bottom', label: msg`Texto abajo`, Icon: ArrowDownToLine },
            ]}
          />
        </div>
        <div className="text-props__row">
          <Toggles
            label={t`Decoración`}
            value={decoration}
            onChange={(next) => setStyle({ textDecoration: next })}
            options={[
              { id: 'none', label: msg`Sin decoración`, Icon: Minus },
              { id: 'underline', label: msg`Subrayado`, Icon: Underline },
              { id: 'strikethrough', label: msg`Tachado`, Icon: Strikethrough },
            ]}
          />
          <Toggles
            label={t`Mayúsculas y minúsculas`}
            value={textCase}
            onChange={(next) => setStyle({ textCase: next })}
            options={[
              { id: 'original', label: msg`Como se escribió`, Icon: Minus },
              { id: 'upper', label: msg`Mayúsculas`, Icon: CaseUpper },
              { id: 'lower', label: msg`Minúsculas`, Icon: CaseLower },
              { id: 'title', label: msg`Tipo título`, Icon: CaseSensitive },
            ]}
          />
        </div>
        <div className="text-props__row">
          <Toggles
            label={t`Lista`}
            value={list}
            onChange={(next) => changeParagraphs({ list: next })}
            options={[
              { id: 'none', label: msg`Sin lista`, Icon: Pilcrow },
              { id: 'bullet', label: msg`Lista con viñetas`, Icon: List },
              { id: 'ordered', label: msg`Lista numerada`, Icon: ListOrdered },
            ]}
          />
          <Group className="toggle-group" aria-label={t`Sangría`}>
            <Button
              className="icon-button"
              aria-label={t`Menos sangría`}
              isDisabled={!indented}
              onPress={() => changeParagraphs({ indentBy: -1 })}
            >
              <IndentDecrease aria-hidden="true" />
            </Button>
            <Button
              className="icon-button"
              aria-label={t`Más sangría`}
              onPress={() => changeParagraphs({ indentBy: 1 })}
            >
              <IndentIncrease aria-hidden="true" />
            </Button>
          </Group>
        </div>
        <Toggles
          label={t`Tamaño automático`}
          value={autoResize}
          onChange={(next) => {
            if (session.gestureActive) return;
            session.execute(updateNodes, { ids: textIds, props: { autoResize: next } });
          }}
          options={[
            { id: 'width-and-height', label: msg`Ancho automático`, Icon: MoveHorizontal },
            { id: 'height', label: msg`Alto automático`, Icon: MoveVertical },
            { id: 'none', label: msg`Tamaño fijo`, Icon: Square },
          ]}
        />
        <CommitTextField
          id={TEXT_LINK_FIELD}
          label={t`Vínculo`}
          caption={t`Vínculo`}
          placeholder={link === MIXED ? t`Mixto` : t`https://…`}
          value={link === MIXED ? '' : (link ?? '')}
          onCommit={(value) => {
            const url = normalizeLink(value);
            // Como en Figma: un vínculo nuevo se subraya; quitarlo deja el estilo como está.
            setStyle(url ? { link: url, textDecoration: 'underline' } : { link: '' });
          }}
        />
      </div>
    </section>
  );
}

const isOverrideKey = (key: string) => (OVERRIDE_KEYS as readonly string[]).includes(key);

/** Valor común de una lista (o "Mixto"). */
function commonOf<S, T>(list: readonly S[], read: (item: S) => T): Mixed<T> | undefined {
  let found: { value: T } | undefined;
  for (const item of list) {
    const value = read(item);
    if (!found) found = { value };
    else if (!jsonEqual(found.value, value)) return MIXED;
  }
  return found?.value;
}

// ── Estilo (peso e itálica) ───────────────────────────────────────────────────

type StyleOption = { readonly weight: number; readonly italic: boolean };

function closestStyle(
  styles: readonly StyleOption[],
  weight: number,
  italic: boolean,
): StyleOption | undefined {
  const pool = styles.filter((style) => style.italic === italic);
  const candidates = pool.length > 0 ? pool : styles;
  let best: StyleOption | undefined;
  for (const style of candidates) {
    if (!best || Math.abs(style.weight - weight) < Math.abs(best.weight - weight)) best = style;
  }
  return best;
}

function styleName(style: StyleOption): string {
  const name = WEIGHT_NAMES[style.weight] ?? String(style.weight);
  if (!style.italic) return name;
  return style.weight === 400 ? 'Italic' : `${name} Italic`;
}

function StyleSelect({
  fonts,
  family,
  weight,
  italic,
  onChange,
}: {
  fonts: FontService | undefined;
  family: string | undefined;
  weight: Mixed<number> | undefined;
  italic: Mixed<boolean> | undefined;
  onChange: (style: StyleOption) => void;
}) {
  const { t } = useLingui();
  const known = family && fonts ? fonts.stylesOf(family) : [];
  const current =
    weight !== MIXED && weight !== undefined && italic !== MIXED && italic !== undefined
      ? { weight, italic }
      : undefined;
  const styles = [...known];
  if (current && !styles.some((s) => s.weight === current.weight && s.italic === current.italic)) {
    styles.push(current);
  }
  styles.sort((a, b) => a.weight - b.weight || Number(a.italic) - Number(b.italic));
  const keyOf = (style: StyleOption) => `${style.weight}${style.italic ? 'i' : ''}`;
  const options = [
    ...(current ? [] : [{ id: 'mixed', label: t`Mixto` }]),
    ...styles.map((style) => ({ id: keyOf(style), label: styleName(style) })),
  ];
  return (
    <Select
      label={t`Estilo de la fuente`}
      hideLabel
      options={options}
      value={current ? keyOf(current) : 'mixed'}
      onChange={(next) => {
        const style = styles.find((candidate) => keyOf(candidate) === next);
        if (style) onChange(style);
      }}
    />
  );
}

// ── Botones de opción única ───────────────────────────────────────────────────

function Toggles<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Mixed<T> | undefined;
  options: { id: T; label: MessageDescriptor; Icon: LucideIcon }[];
  onChange: (value: T) => void;
}) {
  const { i18n } = useLinguiRuntime();
  return (
    <ToggleButtonGroup
      className="toggle-group"
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={value === MIXED || value === undefined ? [] : [value]}
      onSelectionChange={(keys) => {
        const [next] = [...keys];
        if (typeof next === 'string') onChange(next as T);
      }}
    >
      {options.map(({ id, label: optionLabel, Icon }) => (
        <ToggleButton key={id} id={id} className="icon-button" aria-label={i18n._(optionLabel)}>
          <Icon aria-hidden="true" />
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

// ── Campos con unidad (interlineado y espaciado) ──────────────────────────────

function UnitField<T>({
  label,
  prefix,
  value,
  mixedLabel,
  autoLabel,
  parse,
  onChange,
}: {
  label: string;
  prefix: ReactNode;
  /** Texto a mostrar; `null` si es mixto. */
  value: string | null;
  mixedLabel: string;
  autoLabel?: string;
  parse: (raw: string) => T | undefined;
  onChange: (value: T) => void;
}) {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    const parsed = parse(draft);
    setDraft(undefined);
    if (parsed !== undefined) onChange(parsed);
  };
  const shown = value === 'auto' ? (autoLabel ?? value) : value;
  return (
    <div className="number-field">
      <div className="number-field__group">
        <span className="number-field__prefix number-field__prefix--static" aria-hidden="true">
          {prefix}
        </span>
        <input
          className="number-field__input"
          aria-label={label}
          value={draft ?? shown ?? ''}
          placeholder={value === null ? mixedLabel : undefined}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commit();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setDraft(undefined);
              event.currentTarget.blur();
            }
          }}
          onBlur={commit}
        />
      </div>
    </div>
  );
}

/** "oblicua.app" → "https://oblicua.app"; mail y teléfono quedan como están. Vacío, sin vínculo. */
export function normalizeLink(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || /^[/#]/.test(trimmed)) return trimmed;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
  return `https://${trimmed}`;
}
