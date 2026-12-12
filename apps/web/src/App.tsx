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
} from '@oblicua-canvas/i18n';
import { Button, EmptyState, Panel, Select, ToolRail } from '@oblicua-canvas/ui';
import {
  CodeXml,
  Eye,
  Keyboard,
  LoaderCircle,
  Play,
  Search,
  Share2,
  TriangleAlert,
} from 'lucide-react';
import { useEffect } from 'react';
import { I18nProvider as AriaI18nProvider, ToggleButton } from 'react-aria-components';
import { AccountDialog } from './account/AccountPanel';
import { OblicuaPanel } from './ai/OblicuaPanel';
import { useAppView } from './app-view';
import { CanvasView } from './canvas/CanvasView';
import { ViewMenu } from './canvas/ViewMenu';
import { useViewStore } from './canvas/view-store';
import { useClipboard } from './clipboard';
import { Avatars } from './collab/Avatars';
import { useCollabStore } from './collab/collab';
import { ShareDialog, useStatusText } from './collab/ShareDialog';
import { CommandPalette } from './commands/CommandPalette';
import { CommentsPanel } from './comments/CommentsPanel';
import { ContextMenu } from './context-menu/ContextMenu';
import { setDevMode, useDevMode } from './devmode/devmode';
import { InspectPanel } from './devmode/InspectPanel';
import {
  DocumentProvider,
  leaveRoomLink,
  useDocument,
  useDocumentVersion,
  useSaveStatus,
  useSession,
} from './document';
import { FileMenu } from './files/FileMenu';
import { openFile, useFileNotice } from './files/files';
import { FindPanel } from './find/FindPanel';
import { goHome, useThumbnailAutosave } from './home/actions';
import { HomeScreen } from './home/HomeScreen';
import { isPlaceableImage, placeImageFiles } from './images/place';
import { LayersPanel } from './panels/LayersPanel';
import { PagesList } from './panels/PagesList';
import { PropertiesPanel } from './panels/properties/PropertiesPanel';
import { PluginsHost } from './plugins/PluginsHost';
import { PluginsMenu } from './plugins/PluginsMenu';
import { PrototypePlayer, usePlayer } from './prototype/PrototypePlayer';
import { ShortcutsDialog } from './ShortcutsDialog';
import { useShortcuts } from './shortcuts';
import { READ_ONLY_TOOLS, TOOLS, useToolStore } from './tools';
import { VariablesDialog } from './VariablesDialog';
import { useVersionAutosave } from './versions/actions';
import { VersionsDialog } from './versions/VersionsDialog';
import { WebImportDialog } from './web-import/WebImportDialog';

export function App() {
  return (
    <LinguiProvider i18n={i18n}>
      <WithDocument />
    </LinguiProvider>
  );
}

/** El Inicio o el editor (como en Figma). */
function Screens() {
  const view = useAppView((state) => state.view);
  return (
    <>
      {view === 'home' ? <HomeScreen /> : <Editor />}
      <AccountDialog />
    </>
  );
}

function WithDocument() {
  const { t } = useLingui();
  return (
    <DocumentProvider names={{ document: t`Sin título`, page: t`Página 1` }}>
      <Screens />
    </DocumentProvider>
  );
}

const currentController = () => useViewStore.getState().controller;
const openHelp = () => useViewStore.getState().setHelpOpen(true);
const openPalette = () => useViewStore.getState().setPaletteOpen(true);

function Editor() {
  const { t, i18n: active } = useLingui();
  const locale: Locale = isLocale(active.locale) ? active.locale : 'es';
  const session = useSession();
  const documentState = useDocument();
  const versions = documentState.status === 'ready' ? documentState.document.versions : undefined;
  useDocumentVersion(session);
  const name = session ? session.doc.require(session.doc.rootId).name : '';

  useShortcuts({ session, controller: currentController, openHelp, openPalette });
  useThumbnailAutosave(session);
  useVersionAutosave(session, versions);
  useClipboard(session, currentController);

  useEffect(() => {
    document.title = name ? t`${name} — Oblicua Canvas` : 'Oblicua Canvas';
  }, [name, t]);

  return (
    <AriaI18nProvider locale={locale}>
      {/* Soltar un archivo .ocanvas sobre el editor lo abre. */}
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
        <RightPanel session={session} />
        <StatusBar locale={locale} />
        <ShortcutsDialog />
        <CommandPalette session={session} />
        <ContextMenu session={session} />
        <WebImportDialog session={session} />
        <VersionsDialog session={session} store={versions} />
        <FindPanel session={session} />
        <ShareDialog />
        {session ? <PrototypePlayer session={session} /> : null}
        {session ? <VariablesDialog session={session} /> : null}
        <PluginsHost session={session} />
        {session ? <OblicuaPanel session={session} /> : null}
      </div>
    </AriaI18nProvider>
  );
}

function TopBar({ locale, documentName }: { locale: Locale; documentName: string }) {
  const { t } = useLingui();
  const languages = LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }));
  const readOnly = useCollabStore((state) => state.readOnly);
  const devMode = useDevMode((state) => state.active);
  const setShareOpen = useCollabStore((state) => state.setShareOpen);
  const ready = useDocument().status === 'ready';

  return (
    <header className="topbar">
      <h1 className="topbar__heading">
        <Button
          variant="ghost"
          className="topbar__brand"
          onPress={() => void goHome()}
          aria-describedby="topbar-home-hint"
        >
          <img src="/oblicua-simbolo.png" alt="" width={22} height={22} />
          <span className="topbar__name">Oblicua Canvas</span>
        </Button>
      </h1>
      <span id="topbar-home-hint" className="visually-hidden">
        {t`Ir al inicio`}
      </span>
      <FileMenu />
      <PluginsMenu />
      <ViewMenu />
      <p className="topbar__document">{documentName}</p>
      {readOnly ? (
        <span className="topbar__badge" data-testid="solo-lectura">
          <Eye size={12} aria-hidden="true" />
          {t`Solo lectura`}
        </span>
      ) : null}
      <div className="topbar__actions">
        <ToggleButton
          className="devmode-toggle"
          isSelected={devMode}
          onChange={setDevMode}
          isDisabled={!ready}
          aria-label={t`Desarrollo (modo desarrollador)`}
        >
          <CodeXml size={14} aria-hidden="true" />
          <span>{t`Desarrollo`}</span>
        </ToggleButton>
        <Avatars />
        <Button
          variant="ghost"
          onPress={() => usePlayer.getState().setOpen(true)}
          isDisabled={!ready}
          aria-label={t`Presentar el prototipo`}
        >
          <Play size={16} aria-hidden="true" />
        </Button>
        <Button
          variant="primary"
          onPress={() => setShareOpen(true)}
          isDisabled={!ready}
          className="topbar__share"
        >
          <Share2 size={14} aria-hidden="true" />
          {t`Compartir`}
        </Button>
        <Button variant="ghost" onPress={openPalette} aria-label={t`Acciones rápidas`}>
          <Search aria-hidden="true" />
        </Button>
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
  const readOnly = useToolStore((state) => state.readOnly);

  // Con un enlace de solo lectura solo quedan Mover y Mano (como en Figma).
  const available = readOnly ? TOOLS.filter((tool) => READ_ONLY_TOOLS.includes(tool.id)) : TOOLS;
  const items = available.map(({ id, label, shortcut, shift, Icon }) => ({
    id,
    label: runtime._(label),
    shortcut: shift ? `⇧${shortcut}` : shortcut,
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
    const name = (state.error as { name?: string } | undefined)?.name;
    if (name === 'RemoteDeniedError' || name === 'RemoteTimeoutError') {
      return (
        <div className="left-panel__error">
          <EmptyState
            icon={<TriangleAlert />}
            title={t`No se pudo abrir el enlace`}
            description={
              name === 'RemoteDeniedError'
                ? t`El enlace no es válido o ya venció. Pide uno nuevo a quien lo compartió.`
                : t`El servidor de colaboración no responde. Recarga la página para intentarlo de nuevo.`
            }
          />
          <Button onPress={() => void leaveRoomLink().catch(() => undefined)}>
            {t`Abrir mis documentos`}
          </Button>
        </div>
      );
    }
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

/** Panel derecho: propiedades o, con la herramienta Comentar, la lista de comentarios (H21). */
function RightPanel({ session }: { session: ReturnType<typeof useSession> }) {
  const { t } = useLingui();
  const commenting = useToolStore((state) => state.active === 'comment');
  const state = useDocument();
  const comments = state.status === 'ready' ? state.document.comments : undefined;
  const devMode = useDevMode((current) => current.active);
  if (commenting && session && comments) {
    return (
      <Panel title={t`Comentarios`} className="editor__properties">
        <CommentsPanel session={session} comments={comments} />
      </Panel>
    );
  }
  if (devMode && session) {
    return (
      <Panel title={t`Inspeccionar`} className="editor__properties">
        <InspectPanel session={session} />
      </Panel>
    );
  }
  return (
    <Panel title={t`Propiedades`} className="editor__properties">
      {session ? <Properties session={session} /> : null}
    </Panel>
  );
}

/**
 * Panel de propiedades. Con un enlace de solo lectura se ve, pero sus controles quedan
 * deshabilitados (la sesión tampoco aplicaría los cambios).
 */
function Properties({ session }: { session: NonNullable<ReturnType<typeof useSession>> }) {
  const readOnly = useCollabStore((state) => state.readOnly);
  if (!readOnly) return <PropertiesPanel session={session} />;
  return (
    <fieldset disabled className="properties-readonly">
      <PropertiesPanel session={session} />
    </fieldset>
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
  const remoteStatus = useCollabStore((state) => state.status);
  const statusText = useStatusText();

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
      {remoteStatus ? (
        <span className="statusbar__remote" role="status" data-status={remoteStatus}>
          {statusText(remoteStatus)}
        </span>
      ) : null}
      <span className="statusbar__zoom" data-testid="zoom">{t`Zoom: ${zoom}`}</span>
      {/* Lo publicado no dice nada de la versión, como Figma; en desarrollo sí, para no confundirlos. */}
      {import.meta.env.DEV ? <span>{t`Versión de desarrollo`}</span> : null}
    </footer>
  );
}
