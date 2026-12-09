import { useLingui } from '@lingui/react/macro';
import {
  applyStyle,
  createStyle,
  type NodeId,
  type Session,
  type StyleKind,
  stylesOf,
} from '@oblicua-canvas/core';
import type { Paint, Style } from '@oblicua-canvas/format';
import { LayoutGrid, Sparkles, Unlink } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { runCommand } from './run-command';
import { colorCss } from './VariablePicker';
import { WindowHeader } from './WindowHeader';

/** Qué tipo de estilo corresponde a cada clase de propiedad. */
const STYLE_TYPE: Record<StyleKind, Style['type']> = {
  fill: 'paint',
  stroke: 'paint',
  effect: 'effect',
  text: 'text',
};

/** La propiedad de la capa de la que sale (y a la que vuelve) cada clase de estilo. */
const SOURCE_PROP: Record<StyleKind, string> = {
  fill: 'fills',
  stroke: 'strokes',
  effect: 'effects',
  text: 'characters',
};

/** Fondo CSS de una pintura (la primera de un estilo). */
function paintBackground(paint: Paint | undefined): string {
  if (!paint) return 'transparent';
  if (paint.type === 'solid') return colorCss({ ...paint.color, a: paint.color.a * paint.opacity });
  if (paint.type === 'image') return 'var(--ob-surface-3)';
  return `linear-gradient(90deg, ${[...paint.stops]
    .sort((a, b) => a.position - b.position)
    .map((stop) => `${colorCss(stop.color)} ${stop.position * 100}%`)
    .join(', ')})`;
}

/** Vista previa breve de un estilo: un color, un "Ag" con su tipografía o un ícono. */
export function StylePreview({ style }: { style: Style }) {
  if (style.type === 'paint') {
    return (
      <span
        aria-hidden="true"
        className="variable-item__chip"
        style={{ background: paintBackground(style.paints[0]) }}
      />
    );
  }
  if (style.type === 'effect') return <Sparkles aria-hidden="true" className="style-item__icon" />;
  return (
    <span
      aria-hidden="true"
      className="style-item__text"
      style={{
        ...(style.style.fontFamily ? { fontFamily: style.style.fontFamily } : {}),
        ...(style.style.fontWeight ? { fontWeight: style.style.fontWeight } : {}),
      }}
    >
      Ag
    </span>
  );
}

/** El estilo que tienen aplicado todas esas capas en esa clase (si es el mismo). */
export function appliedStyleId(
  session: Session,
  ids: readonly NodeId[],
  kind: StyleKind,
): string | undefined {
  const prop = SOURCE_PROP[kind];
  let found: string | undefined;
  for (const id of ids) {
    const node = session.doc.get(id) as
      | (Record<string, unknown> & { styleIds?: Record<string, string> })
      | undefined;
    if (!node || !(prop in node)) continue;
    const applied = node.styleIds?.[kind];
    if (applied === undefined) return undefined;
    if (found !== undefined && found !== applied) return undefined;
    found = applied;
  }
  return found;
}

/** Nombre libre para un estilo nuevo: "Estilo 1", "Estilo 2"… */
function freeStyleName(styles: readonly Style[], make: (n: number) => string): string {
  let n = styles.length + 1;
  while (styles.some((style) => style.name === make(n))) n++;
  return make(n);
}

/** Nombre del estilo y cómo se crea: el campo y el botón del final del popover. */
function CreateStyleForm({
  session,
  ids,
  kind,
  onDone,
}: {
  session: Session;
  ids: readonly NodeId[];
  kind: StyleKind;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const [name, setName] = useState(() =>
    freeStyleName(stylesOf(session.doc), (n) => t`Estilo ${n}`),
  );
  const prop = SOURCE_PROP[kind];
  const source = ids.find((id) => prop in (session.doc.get(id) ?? {}));

  const create = () => {
    const trimmed = name.trim();
    if (source === undefined || !trimmed) return;
    const styleId = runCommand(session, createStyle, { id: source, kind, name: trimmed });
    if (styleId === undefined) return;
    const rest = ids.filter((id) => id !== source);
    if (rest.length > 0) runCommand(session, applyStyle, { ids: rest, kind, styleId });
    onDone();
  };

  return (
    <div className="style-create">
      <input
        className="text-field__input"
        aria-label={t`Nombre del estilo nuevo`}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') create();
        }}
      />
      <Button
        className="style-create__button"
        isDisabled={source === undefined || !name.trim()}
        onPress={create}
      >
        {t`Crear estilo`}
      </Button>
    </div>
  );
}

/**
 * Botón "Estilos": la lista de estilos locales de una clase para aplicar a las capas, y el
 * formulario para crear uno nuevo con lo que tiene la capa (como el panel de estilos de Figma).
 */
export function StyleMenu({
  session,
  ids,
  kind,
  label,
}: {
  session: Session;
  ids: readonly NodeId[];
  kind: StyleKind;
  /** Nombre accesible del botón y del popover ("Estilos de Relleno"). */
  label: string;
}) {
  const { t } = useLingui();
  const styles = stylesOf(session.doc).filter((style) => style.type === STYLE_TYPE[kind]);
  const current = appliedStyleId(session, ids, kind);

  return (
    <DialogTrigger>
      <Button className="icon-button" aria-label={label}>
        <LayoutGrid aria-hidden="true" />
      </Button>
      <Popover className="paint-popover variable-popover" placement="left top" offset={8}>
        <WindowHeader title={label} />
        <Dialog className="paint-popover__dialog" aria-label={label}>
          {({ close }) => (
            <div className="variable-list">
              {styles.length === 0 ? (
                <p className="prop-section__note">{t`Todavía no hay estilos de este tipo.`}</p>
              ) : null}
              {styles.map((style) => (
                <Button
                  key={style.id}
                  className="variable-item"
                  data-selected={style.id === current ? '' : undefined}
                  onPress={() => {
                    runCommand(session, applyStyle, { ids, kind, styleId: style.id });
                    close();
                  }}
                >
                  <StylePreview style={style} />
                  <span className="variable-item__name">{style.name}</span>
                </Button>
              ))}
              <CreateStyleForm session={session} ids={ids} kind={kind} onDone={close} />
            </div>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** El estilo aplicado: su vista previa, su nombre y "Desvincular" (la capa conserva los valores). */
export function StyleRow({
  session,
  ids,
  kind,
  styleId,
}: {
  session: Session;
  ids: readonly NodeId[];
  kind: StyleKind;
  styleId: string;
}) {
  const { t } = useLingui();
  const style = stylesOf(session.doc).find((item) => item.id === styleId);
  if (!style) return null;
  const name = style.name;
  return (
    <div className="style-row">
      <span className="style-row__body">
        <StylePreview style={style} />
        <span className="style-row__name">{name}</span>
      </span>
      <Button
        className="icon-button"
        aria-label={t`Desvincular el estilo ${name}`}
        onPress={() => runCommand(session, applyStyle, { ids, kind, styleId: '' })}
      >
        <Unlink aria-hidden="true" />
      </Button>
    </div>
  );
}
