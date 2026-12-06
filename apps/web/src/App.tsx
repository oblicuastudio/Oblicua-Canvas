import { I18nProvider as LinguiProvider, useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { NodeId, Session } from '@oblik/core';
import {
  activateLocale,
  i18n,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblik/i18n';
import { EmptyState, Panel, Select, ToolRail } from '@oblik/ui';
import { Layers, LoaderCircle, PencilRuler, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import { type MouseEvent, useEffect } from 'react';
import { I18nProvider as AriaI18nProvider } from 'react-aria-components';
import {
  DocumentProvider,
  useDocument,
  useDocumentVersion,
  useSaveStatus,
  useSelection,
  useSession,
} from './document';
import { CREATION_TOOLS, createAt, NODE_KINDS } from './nodes';
import { useEditShortcuts, useToolShortcuts } from './shortcuts';
import { TOOLS, useToolStore } from './tools';

export function App() {
  return (
    <LinguiProvider i18n={i18n}>
      <WithDocument />
    </LinguiProvider>
  );
}

function WithDocument() {
  const { t } = useLingui();
  return (
    <DocumentProvider names={{ document: t`Sin título`, page: t`Página 1` }}>
      <Editor />
    </DocumentProvider>
  );
}

function Editor() {
  const { t, i18n: active } = useLingui();
  const locale: Locale = isLocale(active.locale) ? active.locale : 'es';
  const session = useSession();
  useDocumentVersion(session);
  const name = session ? session.doc.require(session.doc.rootId).name : '';

  useToolShortcuts();
  useEditShortcuts(session);

  useEffect(() => {
    document.title = name ? t`${name} — Oblik` : 'Oblik';
  }, [name, t]);

  return (
    <AriaI18nProvider locale={locale}>
      <div className="editor">
        <TopBar locale={locale} documentName={name} />
        <Tools />
        <Panel title={t`Capas`} className="editor__layers">
          <LayersPanel />
        </Panel>
        <Canvas session={session} />
        <Panel title={t`Propiedades`} className="editor__properties">
          <EmptyState
            icon={<SlidersHorizontal />}
            title={t`Nada seleccionado`}
            description={t`Selecciona una capa para ver y editar sus propiedades.`}
          />
        </Panel>
        <StatusBar />
      </div>
    </AriaI18nProvider>
  );
}

function TopBar({ locale, documentName }: { locale: Locale; documentName: string }) {
  const { t } = useLingui();
  const languages = LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }));

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <img src="/oblicua-core-192.png" alt="" width={22} height={22} />
        <h1 className="topbar__name">Oblik</h1>
      </div>
      <p className="topbar__document">{documentName}</p>
      <div className="topbar__actions">
        <Select
          label={t`Idioma`}
          hideLabel
          options={languages}
          value={locale}
          onChange={async (next) => {
            await activateLocale(next);
            rememberLocale(next);
          }}
        />
      </div>
    </header>
  );
}

function Tools() {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const setActive = useToolStore((state) => state.setActive);

  const items = TOOLS.map(({ id, label, shortcut, Icon }) => ({
    id,
    label: runtime._(label),
    shortcut,
    icon: <Icon aria-hidden="true" />,
  }));

  return (
    <nav className="editor__rail" aria-label={t`Herramientas del lienzo`}>
      <ToolRail
        label={t`Herramientas`}
        groupLabel={t`Herramienta activa`}
        items={items}
        selected={active}
        onSelect={setActive}
      />
    </nav>
  );
}

/**
 * Lienzo. El dibujo llega en H3; por ahora, con una herramienta de forma, un clic crea la
 * forma en ese punto (y aparece en Capas).
 */
function Canvas({ session }: { session: Session | undefined }) {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const tool = useToolStore((state) => state.active);
  const setTool = useToolStore((state) => state.setActive);
  const kind = CREATION_TOOLS[tool];

  function onClick(event: MouseEvent<HTMLElement>) {
    if (!session || !kind) return;
    const box = event.currentTarget.getBoundingClientRect();
    const label = runtime._(NODE_KINDS[kind]?.label ?? { id: kind });
    createAt(session, kind, event.clientX - box.left, event.clientY - box.top, label, t`Texto`);
    setTool('move');
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: crear con el puntero es un atajo; el teclado tendrá su camino en H4.
    <main
      className="editor__canvas"
      aria-label={t`Lienzo`}
      data-creating={kind ? '' : undefined}
      onClick={onClick}
    >
      <EmptyState
        icon={<PencilRuler />}
        title={t`Lienzo en construcción`}
        description={t`El dibujo sobre el lienzo llega en el hito H3. Mientras tanto, las formas que crees aparecen en Capas.`}
      />
    </main>
  );
}

function LayersPanel() {
  const { t } = useLingui();
  const state = useDocument();
  const session = state.status === 'ready' ? state.document.session : undefined;
  useDocumentVersion(session);
  const selection = useSelection(session);

  if (state.status === 'loading') {
    return <EmptyState icon={<LoaderCircle />} title={t`Abriendo documento…`} />;
  }
  if (state.status === 'error' || !session) {
    return (
      <EmptyState
        icon={<TriangleAlert />}
        title={t`No se pudo abrir el documento`}
        description={t`Recarga la página para intentarlo de nuevo.`}
      />
    );
  }

  const roots = session.doc.childrenOf(session.currentPage);
  if (roots.length === 0) {
    return (
      <EmptyState
        icon={<Layers />}
        title={t`El documento está vacío`}
        description={t`Las capas que crees aparecerán aquí.`}
      />
    );
  }
  return (
    <ul className="layers" aria-label={t`Capas de la página`}>
      {[...roots].reverse().map((id) => (
        <LayerItem key={id} session={session} id={id} depth={0} selection={selection} />
      ))}
    </ul>
  );
}

function LayerItem({
  session,
  id,
  depth,
  selection,
}: {
  session: Session;
  id: NodeId;
  depth: number;
  selection: readonly NodeId[];
}) {
  const { i18n: runtime } = useLinguiRuntime();
  const node = session.doc.require(id);
  const kind = NODE_KINDS[node.type];
  const Icon = kind?.Icon;
  const name = node.name || (kind ? runtime._(kind.label) : node.type);
  const children = session.doc.childrenOf(id);
  const selected = selection.includes(id);

  return (
    <li>
      <button
        type="button"
        className="layers__item"
        aria-pressed={selected}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={(event) => {
          if (event.shiftKey) {
            session.select(
              selected ? selection.filter((other) => other !== id) : [...selection, id],
            );
          } else {
            session.select([id]);
          }
        }}
      >
        {Icon ? <Icon aria-hidden="true" /> : null}
        <span>{name}</span>
      </button>
      {children.length > 0 ? (
        <ul>
          {[...children].reverse().map((child) => (
            <LayerItem
              key={child}
              session={session}
              id={child}
              depth={depth + 1}
              selection={selection}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function StatusBar() {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const tool = TOOLS.find((candidate) => candidate.id === active);
  const toolName = tool ? runtime._(tool.label) : '';
  const saveStatus = useSaveStatus();

  const saveText =
    saveStatus === 'saved'
      ? t`Guardado en este dispositivo`
      : saveStatus === 'error'
        ? t`No se pudo guardar`
        : saveStatus
          ? t`Guardando…`
          : '';

  return (
    <footer className="statusbar">
      <span aria-live="polite">{t`Herramienta: ${toolName}`}</span>
      <span className="statusbar__save" role="status" data-status={saveStatus}>
        {saveText}
      </span>
      <span>{t`Versión de desarrollo`}</span>
    </footer>
  );
}
