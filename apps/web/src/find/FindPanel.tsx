import { useLingui } from '@lingui/react/macro';
import { type FindMatch, findText, replaceMatches, type Session } from '@oblicua-canvas/core';
import { Button } from '@oblicua-canvas/ui';
import {
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Files,
  WholeWord,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Input, SearchField, TextField, ToggleButton } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion } from '../document';
import { pushToast } from '../plugins/store';
import { useToolStore } from '../tools';
import { useFindStore } from './store';

/**
 * Buscar y reemplazar (H36, ADR 0052), como en Figma: Ctrl/⌘+F abre el panel sobre el lienzo.
 * Busca en el contenido de los textos y en los nombres de las capas; Enter va a la siguiente
 * coincidencia y Mayús+Enter a la anterior. Reemplazar cambia solo textos.
 */
export function FindPanel({ session }: { session: Session | undefined }) {
  const find = useFindStore();
  if (!find.open || !session) return null;
  return <FindPanelContent session={session} />;
}

function FindPanelContent({ session }: { session: Session }) {
  const { t } = useLingui();
  const find = useFindStore();
  const readOnly = useToolStore((state) => state.readOnly);
  const version = useDocumentVersion(session);
  const input = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` cambia con el documento.
  const matches = useMemo(
    () =>
      findText(
        session.doc,
        find.allPages ? session.doc.pages() : [session.currentPage],
        find.query,
        { matchCase: find.matchCase, wholeWord: find.wholeWord },
      ),
    [session, version, find.query, find.matchCase, find.wholeWord, find.allPages],
  );
  // -1: todavía no se fue a ninguna (el primer Enter va a la primera).
  const index = matches.length === 0 ? -1 : Math.min(find.index, matches.length - 1);
  const current = index >= 0 ? matches[index] : undefined;
  const replaceable = matches.filter((match) => match.field === 'characters');

  // Cada Ctrl/⌘+F vuelve a la búsqueda con el texto elegido, para escribir encima.
  // biome-ignore lint/correctness/useExhaustiveDependencies: se repite con cada pedido.
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [find.focusToken]);

  const go = (target: FindMatch | undefined) => {
    if (!target) return;
    if (target.page !== session.currentPage) session.setCurrentPage(target.page);
    session.select([target.id]);
    // Si no se ve, la vista se centra en la capa (después del cambio de página).
    setTimeout(() => {
      const controller = useViewStore.getState().controller;
      const bounds = session.doc.worldBounds(target.id);
      if (!controller || !bounds) return;
      const view = controller.view;
      const inside =
        bounds.x >= view.x &&
        bounds.y >= view.y &&
        bounds.x + bounds.width <= view.x + view.width &&
        bounds.y + bounds.height <= view.y + view.height;
      if (!inside) {
        controller.centerOnPoint({
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height / 2,
        });
      }
    }, 0);
  };

  const step = (direction: 1 | -1) => {
    if (matches.length === 0) return;
    const next =
      index < 0
        ? direction === 1
          ? 0
          : matches.length - 1
        : (index + direction + matches.length) % matches.length;
    find.set({ index: next });
    go(matches[next]);
  };

  const replaceOne = () => {
    if (current?.field !== 'characters' || session.gestureActive) return;
    session.execute(replaceMatches, { matches: [current], replacement: find.replacement });
    // La siguiente coincidencia ocupa el lugar de la reemplazada.
    const after = findText(
      session.doc,
      find.allPages ? session.doc.pages() : [session.currentPage],
      find.query,
      { matchCase: find.matchCase, wholeWord: find.wholeWord },
    );
    const keep = Math.min(Math.max(index, 0), after.length - 1);
    find.set({ index: keep });
    go(after[keep]);
  };

  const replaceAll = () => {
    if (replaceable.length === 0 || session.gestureActive) return;
    const count = session.execute(replaceMatches, {
      matches: replaceable,
      replacement: find.replacement,
    });
    pushToast(
      count === 1 ? t`Se reemplazó 1 coincidencia` : t`Se reemplazaron ${count} coincidencias`,
    );
  };

  const close = () => {
    find.close();
    // El foco vuelve al lienzo, como al cerrar cualquier panel flotante.
    document.querySelector<HTMLElement>('.editor__canvas')?.focus();
  };

  // Un botón que se deshabilita (Reemplazar todo, al no quedar nada) deja el foco en la página:
  // Esc igual cierra el panel.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `close` usa el estado actual del panel.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.activeElement !== document.body) return;
      event.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const status =
    find.query === ''
      ? ''
      : matches.length === 0
        ? t`Sin resultados`
        : index < 0
          ? matches.length === 1
            ? t`1 resultado`
            : t`${matches.length} resultados`
          : t`${index + 1} de ${matches.length}`;

  return (
    <section
      className="find-panel"
      aria-label={t`Buscar y reemplazar`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className="find-panel__row">
        <Button
          variant="ghost"
          className="find-panel__expand"
          onPress={() => find.set({ showReplace: !find.showReplace })}
          aria-label={find.showReplace ? t`Ocultar reemplazar` : t`Mostrar reemplazar`}
          aria-expanded={find.showReplace}
          isDisabled={readOnly}
        >
          {find.showReplace ? (
            <ChevronDown aria-hidden="true" />
          ) : (
            <ChevronRight aria-hidden="true" />
          )}
        </Button>
        <SearchField
          className="find-panel__field"
          aria-label={t`Buscar`}
          value={find.query}
          onChange={(query) => find.set({ query, index: -1 })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              step(event.shiftKey ? -1 : 1);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              close();
            }
          }}
        >
          <Input ref={input} className="find-panel__input" placeholder={t`Buscar en la página…`} />
        </SearchField>
        <span className="find-panel__status" role="status">
          {status}
        </span>
        <ToggleButton
          className="find-panel__toggle"
          isSelected={find.matchCase}
          onChange={(matchCase) => find.set({ matchCase, index: -1 })}
          aria-label={t`Distinguir mayúsculas`}
        >
          <CaseSensitive size={16} aria-hidden="true" />
        </ToggleButton>
        <ToggleButton
          className="find-panel__toggle"
          isSelected={find.wholeWord}
          onChange={(wholeWord) => find.set({ wholeWord, index: -1 })}
          aria-label={t`Solo palabras completas`}
        >
          <WholeWord size={16} aria-hidden="true" />
        </ToggleButton>
        <ToggleButton
          className="find-panel__toggle"
          isSelected={find.allPages}
          onChange={(allPages) => find.set({ allPages, index: -1 })}
          aria-label={t`Buscar en todas las páginas`}
        >
          <Files size={16} aria-hidden="true" />
        </ToggleButton>
        <Button
          variant="ghost"
          onPress={() => step(-1)}
          isDisabled={matches.length === 0}
          aria-label={t`Coincidencia anterior`}
        >
          <ChevronUp aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          onPress={() => step(1)}
          isDisabled={matches.length === 0}
          aria-label={t`Coincidencia siguiente`}
        >
          <ChevronDown aria-hidden="true" />
        </Button>
        <Button variant="ghost" onPress={close} aria-label={t`Cerrar la búsqueda`}>
          <X aria-hidden="true" />
        </Button>
      </div>
      {find.showReplace && !readOnly ? (
        <div className="find-panel__row find-panel__row--replace">
          <TextField
            className="find-panel__field"
            aria-label={t`Reemplazar con`}
            value={find.replacement}
            onChange={(replacement) => find.set({ replacement })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                replaceOne();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                close();
              }
            }}
          >
            <Input className="find-panel__input" placeholder={t`Reemplazar con…`} />
          </TextField>
          <Button
            variant="secondary"
            onPress={replaceOne}
            isDisabled={current?.field !== 'characters'}
          >
            {t`Reemplazar`}
          </Button>
          <Button variant="secondary" onPress={replaceAll} isDisabled={replaceable.length === 0}>
            {t`Reemplazar todo`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
