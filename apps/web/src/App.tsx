import { I18nProvider as LinguiProvider, useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { i18n, isLocale, type Locale } from '@oblicua-canvas/i18n';
import { Button, EmptyState, Panel, ToolRail } from '@oblicua-canvas/ui';
import {
  Eye,
  LoaderCircle,
  Minus,
  Play,
  Plus,
  Scan,
  Share2,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Button as AriaButton,
  I18nProvider as AriaI18nProvider,
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from 'react-aria-components';
import { AccountDialog } from './account/AccountPanel';
import { NoticesBell } from './account/NoticesBell';
import { OblicuaPanel, useOblicuaAi } from './ai/OblicuaPanel';
import { useAppView } from './app-view';
import { CanvasView } from './canvas/CanvasView';
import type { ZoomAction } from './canvas/navigation';
import { useViewStore } from './canvas/view-store';
import { useClipboard } from './clipboard';
import { Avatars } from './collab/Avatars';
import { useCollabStore } from './collab/collab';
import { ShareDialog, useStatusText } from './collab/ShareDialog';
import { CommandPalette } from './commands/CommandPalette';
import { CommentsPanel } from './comments/CommentsPanel';
import { ContextMenu } from './context-menu/ContextMenu';
import { InspectPanel } from './devmode/InspectPanel';
import {
  DocumentProvider,
  leaveRoomLink,
  useDocument,
  useDocumentValue,
  usePanelVersion,
  useSaveStatus,
  useSelection,
  useSession,
} from './document';
import { openFile, useFileNotice } from './files/files';
import { FindPanel } from './find/FindPanel';
import { goHome, useThumbnailAutosave } from './home/actions';
import { HomeScreen } from './home/HomeScreen';
import { isPlaceableImage, placeImageFiles } from './images/place';
import { MODE_TOOLS, useEditorMode } from './modes';
import { LayersPanel } from './panels/LayersPanel';
import { PagesList } from './panels/PagesList';
import { PropertiesPanel } from './panels/properties/PropertiesPanel';
import { PrototypeSection } from './panels/properties/PrototypeSection';
import { VariablesTab } from './panels/VariablesTab';
import { PluginsHost } from './plugins/PluginsHost';
import { PrototypePlayer, usePlayer } from './prototype/PrototypePlayer';
import { ErrorBoundary } from './recovery';
import { ResourcesPanel } from './resources/ResourcesPanel';
import { ShortcutsDialog } from './ShortcutsDialog';
import { useShortcuts } from './shortcuts';
import { READ_ONLY_TOOLS, SHAPE_TOOLS, TOOLS, useToolStore } from './tools';
import { MainMenu } from './topbar/MainMenu';
import { ModeSwitch } from './topbar/ModeSwitch';
import { useAnimatedWidth } from './topbar/useAnimatedWidth';
import { formatZoom, ZoomMenu } from './topbar/ZoomMenu';
import { VariablesDialog } from './VariablesDialog';
import { useVersionAutosave } from './versions/actions';
import { VersionsDialog } from './versions/VersionsDialog';
import { WebImportDialog } from './web-import/WebImportDialog';
import { SessionTools } from './whiteboard/SessionTools';
import { ToolOptions } from './whiteboard/ToolOptions';

export function App() {
  return (
    <LinguiProvider i18n={i18n}>
      <ErrorBoundary>
        <WithDocument />
      </ErrorBoundary>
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
  const mode = useEditorMode(session);
  const documentState = useDocument();
  const versions = documentState.status === 'ready' ? documentState.document.versions : undefined;
  const name = useDocumentValue(session, () => session?.doc.get(session.doc.rootId)?.name ?? '');

  useShortcuts({ session, controller: currentController, openHelp, openPalette });
  useThumbnailAutosave(session);
  // Cada modo trae sus herramientas.
  useEffect(() => {
    useToolStore.getState().setAllowed(MODE_TOOLS[mode]);
  }, [mode]);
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
        data-mode={mode}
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
        <LeftCard />
        <CanvasView session={session} />
        <ToolDock locale={locale} />
        <RightPanel session={session} />
        <StatusBar />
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
  const readOnly = useCollabStore((state) => state.readOnly);
  const setShareOpen = useCollabStore((state) => state.setShareOpen);
  const ready = useDocument().status === 'ready';
  const session = useSession();
  const mode = useEditorMode(session);

  return (
    <header className="topbar">
      <div className="topbar__start">
        <h1 className="topbar__heading">
          <Button
            variant="ghost"
            className="topbar__brand"
            onPress={() => void goHome()}
            aria-label="Oblicua Canvas"
            aria-describedby="topbar-home-hint"
          >
            <img src="/oblicua-simbolo.png" alt="" width={26} height={26} />
          </Button>
        </h1>
        <span id="topbar-home-hint" className="visually-hidden">
          {t`Ir al inicio`}
        </span>
        <MainMenu documentName={documentName} locale={locale} />
        {readOnly ? (
          <span className="topbar__badge" data-testid="solo-lectura">
            <Eye size={12} aria-hidden="true" />
            {t`Solo lectura`}
          </span>
        ) : null}
      </div>

      {/* Los modos, al centro y a la vista (ADR 0075). */}
      <div className="topbar__modes">
        <ModeSwitch session={session} />
      </div>

      <div className="topbar__end">
        {mode === 'whiteboard' ? <SessionTools /> : null}
        <Avatars />
        <NoticesBell />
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
      </div>
    </header>
  );
}

/**
 * Barra de herramientas abajo al centro (ADR 0075), como en Figma: las herramientas del modo,
 * sus opciones a la vista (encima de la barra) y OBLICUA AI.
 */
function ToolDock({ locale }: { locale: Locale }) {
  const { t } = useLingui();
  const session = useSession();
  const aiOpen = useOblicuaAi((state) => state.open);
  const bar = useRef<HTMLDivElement>(null);
  useAnimatedWidth(bar);
  return (
    <div className="floating-bar tool-dock" ref={bar}>
      <Tools />
      <ToolOptions />
      <span className="floating-bar__divider" aria-hidden="true" />
      <AriaButton
        className="floating-bar__ai"
        isDisabled={!session}
        aria-expanded={aiOpen}
        aria-label={t`Usar OBLICUA AI`}
        onPress={() => useOblicuaAi.getState().setOpen(!aiOpen)}
      >
        <Sparkles aria-hidden="true" />
      </AriaButton>
      <span className="floating-bar__divider" aria-hidden="true" />
      {/* El zoom, chico: un clic lo despliega con alejar, acercar y ver todo (ADR 0078). */}
      <ZoomControl locale={locale} />
    </div>
  );
}

function Tools() {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const setActive = useToolStore((state) => state.setActive);
  const readOnly = useToolStore((state) => state.readOnly);
  const allowed = useToolStore((state) => state.allowed);
  const lastShape = useToolStore((state) => state.lastShape);

  // Las del modo (ADR 0062); con un enlace de solo lectura, solo Mover, Mano y Comentar. Las
  // formas van en un solo botón, el de la última usada (las demás, a la vista al elegirlo).
  const available = allowed
    .filter((id) => !SHAPE_TOOLS.includes(id) || id === lastShape)
    .map((id) => TOOLS.find((tool) => tool.id === id))
    .filter(
      (tool): tool is (typeof TOOLS)[number] =>
        tool !== undefined && (!readOnly || READ_ONLY_TOOLS.includes(tool.id)),
    );
  const items = available.map(({ id, label, shortcut, shift, Icon }) => ({
    id,
    label: runtime._(label),
    shortcut: shift ? `⇧${shortcut}` : shortcut,
    icon: <Icon aria-hidden="true" />,
  }));

  return (
    <nav className="floating-bar__tools" aria-label={t`Herramientas del lienzo`}>
      <ToolRail
        label={t`Herramientas`}
        groupLabel={t`Herramienta activa`}
        items={items}
        selected={active}
        onSelect={(id) => {
          // El botón de formas muestra las formas a la vista (con los atajos, no).
          if (SHAPE_TOOLS.includes(id)) useToolStore.getState().openShapes(id);
          else setActive(id);
        }}
        orientation="horizontal"
      />
    </nav>
  );
}

/**
 * Zoom de la barra de abajo: el porcentaje solo; con un clic se despliega con alejar, acercar
 * y ver todo, y el porcentaje abre el menú completo. Se pliega al tocar afuera o con Esc.
 */
function ZoomControl({ locale }: { locale: Locale }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const zoom = (action: ZoomAction) => useViewStore.getState().controller?.zoom(action);
  const percent = formatZoom(
    useViewStore((state) => state.zoom),
    locale,
  );
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', onEscape);
    };
  }, [open]);
  if (!open) {
    return (
      <AriaButton
        className="zoom-menu"
        data-testid="zoom"
        aria-label={t`Zoom: ${percent}`}
        aria-expanded={false}
        onPress={() => setOpen(true)}
      >
        <span>{percent}</span>
      </AriaButton>
    );
  }
  return (
    <div className="zoom-control" ref={box}>
      <AriaButton
        className="zoom-control__button"
        aria-label={t`Alejar`}
        onPress={() => zoom('out')}
      >
        <Minus aria-hidden="true" />
      </AriaButton>
      <ZoomMenu locale={locale} />
      <AriaButton
        className="zoom-control__button"
        aria-label={t`Acercar`}
        onPress={() => zoom('in')}
      >
        <Plus aria-hidden="true" />
      </AriaButton>
      <AriaButton
        className="zoom-control__button"
        aria-label={t`Ver todo`}
        onPress={() => zoom('fit-all')}
      >
        <Scan aria-hidden="true" />
      </AriaButton>
    </div>
  );
}

/**
 * Tarjeta de la izquierda con pestañas Capas y Recursos (ADR 0076). Con Recursos se ensancha
 * para su columna de secciones. Se sigue llamando "Capas" para los lectores de pantalla.
 */
function LeftCard() {
  const { t } = useLingui();
  const session = useSession();
  const [tab, setTab] = useState<'layers' | 'resources'>('layers');
  return (
    <aside className="ob-panel editor__layers" aria-label={t`Capas`} data-tab={tab}>
      <Tabs
        className="panel-tabs"
        selectedKey={tab}
        onSelectionChange={(key) => setTab(key === 'resources' ? 'resources' : 'layers')}
      >
        <TabList className="panel-tabs__list" aria-label={t`Panel de la izquierda`}>
          <Tab id="layers" className="panel-tabs__tab">
            {t`Capas`}
          </Tab>
          <Tab id="resources" className="panel-tabs__tab">
            {t`Recursos`}
          </Tab>
        </TabList>
        <TabPanel id="layers" className="ob-panel__body">
          <LeftPanel />
        </TabPanel>
        <TabPanel id="resources" className="ob-panel__body">
          {session ? <ResourcesPanel session={session} /> : null}
        </TabPanel>
      </Tabs>
    </aside>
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
  const mode = useEditorMode(session);
  if (commenting && session && comments) {
    return (
      <Panel title={t`Comentarios`} className="editor__properties">
        <CommentsPanel session={session} comments={comments} />
      </Panel>
    );
  }
  if (mode === 'dev' && session) {
    return (
      <Panel title={t`Inspeccionar`} className="editor__properties">
        <InspectPanel session={session} />
      </Panel>
    );
  }
  if (mode === 'prototype' && session) {
    return (
      <Panel title={t`Prototipo`} className="editor__properties">
        <PrototypePanel session={session} />
      </Panel>
    );
  }
  // Diseño y Variables en pestañas, como en Figma (ADR 0075).
  return (
    <aside className="ob-panel editor__properties" aria-label={t`Propiedades`}>
      <Tabs className="panel-tabs" defaultSelectedKey="design">
        <TabList className="panel-tabs__list" aria-label={t`Panel de la derecha`}>
          <Tab id="design" className="panel-tabs__tab">
            {t`Diseño`}
          </Tab>
          <Tab id="variables" className="panel-tabs__tab">
            {t`Variables`}
          </Tab>
        </TabList>
        <TabPanel id="design" className="ob-panel__body">
          {session ? <Properties session={session} /> : null}
        </TabPanel>
        <TabPanel id="variables" className="ob-panel__body">
          {session ? <VariablesTab session={session} /> : null}
        </TabPanel>
      </Tabs>
    </aside>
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

/**
 * Avisos de estado (ADR 0062): ya no hay barra abajo, como en Figma. Un aviso chico flota abajo a
 * la izquierda del lienzo con lo que se guardó, la conexión y los mensajes de archivo.
 */
function StatusBar() {
  const { t } = useLingui();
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
    </footer>
  );
}

/** Panel del modo Prototipo: las interacciones de lo elegido. */
function PrototypePanel({ session }: { session: NonNullable<ReturnType<typeof useSession>> }) {
  const { t } = useLingui();
  const selection = useSelection(session);
  usePanelVersion(session);
  if (selection.length !== 1) {
    return (
      <EmptyState
        icon={<Play />}
        title={t`Elige un marco o una capa`}
        description={t`Desde acá se agregan interacciones y se elige dónde empieza el prototipo.`}
      />
    );
  }
  return (
    <div className="properties">
      <PrototypeSection session={session} ids={selection} />
    </div>
  );
}
