import { I18nProvider as LinguiProvider, useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  activateLocale,
  i18n,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblik/i18n';
import { Button, EmptyState, Panel, Select, ToolRail } from '@oblik/ui';
import { Keyboard, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { I18nProvider as AriaI18nProvider } from 'react-aria-components';
import { CanvasView } from './canvas/CanvasView';
import { useViewStore } from './canvas/view-store';
import { useClipboard } from './clipboard';
import {
  DocumentProvider,
  useDocument,
  useDocumentVersion,
  useSaveStatus,
  useSession,
} from './document';
import { FileMenu } from './files/FileMenu';
import { openFile, useFileNotice } from './files/files';
import { isPlaceableImage, placeImageFiles } from './images/place';
import { LayersPanel } from './panels/LayersPanel';
import { PagesList } from './panels/PagesList';
import { PropertiesPanel } from './panels/properties/PropertiesPanel';
import { ShortcutsDialog } from './ShortcutsDialog';
import { useShortcuts } from './shortcuts';
import { TOOLS, useToolStore } from './tools';
import { VariablesDialog } from './VariablesDialog';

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

const currentController = () => useViewStore.getState().controller;
const openHelp = () => useViewStore.getState().setHelpOpen(true);

function Editor() {
  const { t, i18n: active } = useLingui();
  const locale: Locale = isLocale(active.locale) ? active.locale : 'es';
  const session = useSession();
  useDocumentVersion(session);
  const name = session ? session.doc.require(session.doc.rootId).name : '';

  useShortcuts({ session, controller: currentController, openHelp });
  useClipboard(session, currentController);

  useEffect(() => {
    document.title = name ? t`${name} — Oblik` : 'Oblik';
  }, [name, t]);

  return (
    <AriaI18nProvider locale={locale}>
      {/* Soltar un archivo .oblik sobre el editor lo abre. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: soltar archivos es un atajo; Abrir está en el menú y en Ctrl/⌘+O. */}
      <div
        className="editor"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault();
        }}
        onDrop={(event) => {
          const files = [...event.dataTransfer.files];
          const file = files[0];
          if (!file) return;
          event.preventDefault();
          // Imágenes: se colocan donde se soltaron. Otro archivo: se abre como documento.
          const images = files.filter(isPlaceableImage);
          const controller = currentController();
          if (images.length > 0 && session && controller) {
            void placeImageFiles(session, images, controller.toPage(event.clientX, event.clientY));
            return;
          }
          void openFile(file);
        }}
      >
        <TopBar locale={locale} documentName={name} />
        <Tools />
        <Panel title={t`Capas`} className="editor__layers">
          <LeftPanel />
        </Panel>
        <CanvasView session={session} />
        <Panel title={t`Propiedades`} className="editor__properties">
          {session ? <PropertiesPanel session={session} /> : null}
        </Panel>
        <StatusBar locale={locale} />
        <ShortcutsDialog />
        {session ? <VariablesDialog session={session} /> : null}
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
      <FileMenu />
      <p className="topbar__document">{documentName}</p>
      <div className="topbar__actions">
        <Button variant="ghost" onPress={openHelp} aria-label={t`Atajos de teclado`}>
          <Keyboard aria-hidden="true" />
        </Button>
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

/** Panel izquierdo: páginas y capas, o el estado de carga del documento. */
function LeftPanel() {
  const { t } = useLingui();
  const state = useDocument();
  if (state.status === 'loading') {
    return <EmptyState icon={<LoaderCircle />} title={t`Abriendo documento…`} />;
  }
  if (state.status === 'error') {
    return (
      <EmptyState
        icon={<TriangleAlert />}
        title={t`No se pudo abrir el documento`}
        description={t`Recarga la página para intentarlo de nuevo.`}
      />
    );
  }
  const session = state.document.session;
  return (
    <div className="left-panel">
      <PagesList session={session} />
      <div className="left-panel__layers">
        <LayersPanel session={session} />
      </div>
    </div>
  );
}

/** "100 %" en español, "100%" en inglés; con un decimal por debajo del 10 %. */
function formatZoom(zoom: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: zoom < 0.1 ? 1 : 0,
  }).format(zoom);
}

function StatusBar({ locale }: { locale: Locale }) {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const zoom = formatZoom(
    useViewStore((state) => state.zoom),
    locale,
  );
  const active = useToolStore((state) => state.active);
  const tool = TOOLS.find((candidate) => candidate.id === active);
  const toolName = tool ? runtime._(tool.label) : '';
  const saveStatus = useSaveStatus();
  const notice = useFileNotice((state) => state.notice);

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
      <span className="statusbar__notice" aria-live="polite" data-kind={notice?.kind}>
        {notice?.text ?? ''}
      </span>
      <span className="statusbar__save" role="status" data-status={saveStatus}>
        {saveText}
      </span>
      <span className="statusbar__zoom" data-testid="zoom">{t`Zoom: ${zoom}`}</span>
      <span>{t`Versión de desarrollo`}</span>
    </footer>
  );
}
