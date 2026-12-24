import { useLingui as useLinguiRuntime } from '@lingui/react';
import { Plural, useLingui } from '@lingui/react/macro';
import { isLocale, type Locale } from '@oblicua-canvas/i18n';
import type { StoredDocument } from '@oblicua-canvas/sync';
import { Button as UiButton } from '@oblicua-canvas/ui';
import {
  AppWindow,
  ArrowRight,
  Folder,
  FolderOpen,
  House,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Presentation,
  Scaling,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button as AriaButton,
  I18nProvider as AriaI18nProvider,
  Button,
  Group,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  ToggleButton,
  ToggleButtonGroup,
} from 'react-aria-components';
import { AccountButton } from '../account/AccountPanel';
import { useAccount } from '../account/auth';
import { refreshCloud, useCloud } from '../account/cloud';
import { NoticesBell } from '../account/NoticesBell';
import { useOblicuaAi } from '../ai/OblicuaPanel';
import { SYNC_URL } from '../collab/collab';
import { currentDocument, documentRepository, openDocumentTarget } from '../document';
import { pickAndOpen } from '../files/files';
import { setEditorMode } from '../modes';
import { newDesign, openTemplate, type StartSize } from './actions';
import { type CardAction, RecentCard, TemplateCard } from './HomeCards';
import {
  ConfirmDialog,
  type ConfirmRequest,
  NameDialog,
  type NameRequest,
  SizeDialog,
} from './HomeDialogs';
import './home.css';
import { readIdea } from './idea';
import {
  buildEntries,
  createProject,
  deleteForever,
  deleteProject,
  duplicateEntry,
  type Entry,
  entriesFor,
  expiredTrash,
  type HomeView,
  loadProjects,
  moveToProject,
  moveToTrash,
  type Project,
  pinProject,
  renameEntry,
  renameProject,
  restoreFromTrash,
  setFavorite,
  TRASH_DAYS,
  useProjects,
} from './library';
import { SettingsDialog } from './SettingsDialog';
import { TEMPLATES, type TemplateKind } from './templates';

/** Tamaños de las tarjetas de crear (ADR 0079). */
const START_SIZES = {
  web: { name: 'Escritorio', width: 1440, height: 1024 },
  app: { name: 'iPhone 17 Pro', width: 402, height: 874 },
  slides: { name: 'Diapositiva 16:9', width: 1920, height: 1080 },
  social: { name: 'Instagram (vertical)', width: 1080, height: 1350 },
} satisfies Record<string, StartSize>;

/** Cuántos archivos recientes se ven en el Inicio (el resto, en Mis archivos). */
const RECENT_LIMIT = 8;
const LAYOUT_KEY = 'oblik:home-layout';

/** "hace 5 minutos", "ayer", o la fecha si pasó más de un mes. */
function edited(at: number, locale: string, now = Date.now()): string {
  const seconds = Math.round((at - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(0, 'second');
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs < 30 * 86_400) return format.format(Math.round(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(at));
}

/**
 * Pantalla de Inicio (como la de Figma): crear un archivo, los archivos del dispositivo y de la
 * cuenta, ordenados en favoritos, proyectos y papelera, y la comunidad con plantillas.
 */
export function HomeScreen() {
  const { t, i18n } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const locale: Locale = isLocale(i18n.locale) ? i18n.locale : 'es';
  const [documents, setDocuments] = useState<StoredDocument[]>();
  const [query, setQuery] = useState('');
  // Filtro de la comunidad (ADR 0067): todas, de diseño o de pizarra, a la vista.
  const [templateKind, setTemplateKind] = useState<TemplateKind | 'all'>('all');
  const [view, setView] = useState<HomeView>({ kind: 'recents' });
  // La caja grande busca y, con Enter, crea un diseño nuevo con lo escrito como idea.
  const guess = readIdea(query).size;
  const [naming, setNaming] = useState<NameRequest>();
  const [confirming, setConfirming] = useState<ConfirmRequest>();
  const cloudFiles = useCloud((state) => state.files);
  const uploading = useCloud((state) => state.uploading);
  const signedIn = useAccount((state) => state.status === 'signed-in');
  const profileName = useAccount((state) => state.profile?.name);
  const projects = useProjects((state) => state.projects);
  const firstName = profileName?.trim().split(/\s+/)[0];
  const [busy, setBusy] = useState(false);
  const main = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [sizing, setSizing] = useState(false);
  const [settings, setSettings] = useState(false);
  const [layout, setLayout] = useState<'grid' | 'list'>(() =>
    localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid',
  );
  // Ctrl/⌘+K lleva al buscador, como en el mockup.
  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);

  const refresh = () => {
    void documentRepository()
      .then((repo) => repo.list())
      .then((list) => setDocuments([...list].sort((a, b) => b.updatedAt - a.updatedAt)))
      .catch(() => setDocuments([]));
  };
  useEffect(refresh, []);
  // Al entrar a la cuenta, y cuando termina de subir, se vuelven a leer las listas.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `uploading` y `signedIn` disparan la relectura.
  useEffect(() => {
    refresh();
    if (signedIn && !uploading) void refreshCloud();
  }, [signedIn, uploading]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: entrar o salir de la cuenta cambia de dónde salen los proyectos.
  useEffect(() => {
    if (uploading) return;
    void loadProjects().catch((error: unknown) =>
      console.error('Oblicua Canvas: no se pudieron leer los proyectos', error),
    );
  }, [signedIn, uploading]);

  const entries = useMemo(
    () => buildEntries(documents ?? [], cloudFiles, SYNC_URL),
    [documents, cloudFiles],
  );

  // Lo que lleva más de 30 días en la papelera se borra solo (una vez por visita).
  const purged = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refresh` solo relee la lista.
  useEffect(() => {
    if (purged.current || documents === undefined || (signedIn && cloudFiles === undefined)) {
      return;
    }
    purged.current = true;
    const expired = expiredTrash(entries);
    if (expired.length === 0) return;
    void Promise.all(expired.map((entry) => deleteForever(entry).catch(() => undefined))).finally(
      refresh,
    );
  }, [documents, cloudFiles, signedIn, entries]);

  // Si se borra el proyecto que se está viendo, se vuelve al Inicio.
  useEffect(() => {
    if (view.kind === 'project' && !projects.some((project) => project.id === view.id)) {
      setView({ kind: 'recents' });
    }
  }, [view, projects]);

  useEffect(() => {
    document.title = t`Inicio — Oblicua Canvas`;
  }, [t]);

  const templates = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(locale);
    const ofKind = TEMPLATES.filter(
      (template) => templateKind === 'all' || template.kind === templateKind,
    );
    if (!needle) return ofKind;
    return ofKind.filter((template) =>
      `${runtime._(template.name)} ${runtime._(template.description)}`
        .toLocaleLowerCase(locale)
        .includes(needle),
    );
  }, [query, locale, runtime, templateKind]);

  const visible = useMemo(() => {
    const needle = view.kind === 'recents' ? query.trim().toLocaleLowerCase(locale) : '';
    return entriesFor(view, entries).filter(
      (entry) =>
        needle === '' || (entry.name || t`Sin título`).toLocaleLowerCase(locale).includes(needle),
    );
  }, [entries, view, query, locale, t]);

  const counts = useMemo(() => {
    const byProject = new Map<string, number>();
    let favorites = 0;
    let trash = 0;
    for (const entry of entries) {
      if (entry.trashedAt !== undefined) {
        trash += 1;
        continue;
      }
      if (entry.favorite) favorites += 1;
      if (entry.project) byProject.set(entry.project, (byProject.get(entry.project) ?? 0) + 1);
    }
    return { favorites, trash, byProject };
  }, [entries]);

  const act = (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    void action()
      .catch((error: unknown) => console.error('Oblicua Canvas: no se pudo abrir', error))
      .finally(() => setBusy(false));
  };

  /** Un cambio en la lista: se hace, y después se vuelve a leer. */
  const change = (work: () => Promise<unknown>) => {
    void work()
      .catch((error: unknown) =>
        console.error('Oblicua Canvas: no se pudo cambiar el archivo', error),
      )
      .finally(refresh);
  };

  const go = (next: HomeView) => {
    setView(next);
    main.current?.scrollTo({ top: 0 });
  };

  const askNewProject = (then?: (id: string) => Promise<unknown>) =>
    setNaming({
      title: t`Nuevo proyecto`,
      label: t`Nombre del proyecto`,
      action: t`Crear proyecto`,
      initial: '',
      submit: async (name) => {
        const project = await createProject(name);
        if (project && then) await then(project.id);
        else if (project) go({ kind: 'project', id: project.id });
      },
    });

  const onCardAction = (entry: Entry, action: CardAction) => {
    const name = entry.name || t`Sin título`;
    switch (action.kind) {
      case 'open':
        act(() => openEntry(entry));
        break;
      case 'rename':
        change(() => renameEntry(entry, action.name));
        break;
      case 'duplicate':
        change(() => duplicateEntry(entry, t`${name} (copia)`));
        break;
      case 'favorite':
        change(() => setFavorite(entry, action.value));
        break;
      case 'project':
        change(() => moveToProject(entry, action.id));
        break;
      case 'new-project':
        askNewProject((id) => moveToProject(entry, id).finally(refresh));
        break;
      case 'trash':
        change(() => moveToTrash(entry));
        break;
      case 'restore':
        change(() => restoreFromTrash(entry));
        break;
      case 'delete':
        setConfirming({
          title: t`¿Eliminar para siempre?`,
          text: entry.cloud
            ? t`«${name}» se borra de tu cuenta y de este dispositivo. No se puede deshacer. Quienes tengan un enlace para compartirlo todavía pueden abrirlo.`
            : t`«${name}» se borra de este dispositivo. No se puede deshacer. Si está compartido, la copia del servidor sigue disponible con su enlace.`,
          action: t`Eliminar para siempre`,
          confirm: async () => {
            await deleteForever(entry);
            refresh();
          },
        });
        break;
    }
  };

  const currentProject =
    view.kind === 'project' ? projects.find((project) => project.id === view.id) : undefined;

  const askRenameProject = (id: string, initial: string) =>
    setNaming({
      title: t`Renombrar el proyecto`,
      label: t`Nombre del proyecto`,
      action: t`Guardar`,
      initial,
      submit: (name) => renameProject(id, name),
    });

  const askDeleteProject = (id: string, projectName: string) =>
    setConfirming({
      title: t`¿Eliminar el proyecto?`,
      text: t`Se borra el proyecto «${projectName}». Sus archivos no se borran: siguen en Tus archivos.`,
      action: t`Eliminar proyecto`,
      confirm: async () => {
        await deleteProject(id, entries);
        refresh();
      },
    });

  const startWith = (size?: StartSize) => act(() => newDesign(size));
  const startBoard = () =>
    act(async () => {
      await newDesign();
      const session = currentDocument()?.session;
      setEditorMode(session, 'whiteboard', {
        board: (number) => t`Pizarra ${number}`,
        design: (number) => t`Página ${number}`,
      });
    });
  const startWithAi = () =>
    act(async () => {
      await newDesign();
      useOblicuaAi.getState().setOpen(true, 'images');
    });

  const creates: readonly { id: string; label: string; icon: ReactNode; onPress: () => void }[] = [
    {
      id: 'web',
      label: t`Sitio web`,
      icon: <AppWindow aria-hidden="true" />,
      onPress: () => startWith(START_SIZES.web),
    },
    {
      id: 'app',
      label: t`App móvil`,
      icon: <Smartphone aria-hidden="true" />,
      onPress: () => startWith(START_SIZES.app),
    },
    {
      id: 'slides',
      label: t`Presentación`,
      icon: <Presentation aria-hidden="true" />,
      onPress: () => startWith(START_SIZES.slides),
    },
    {
      id: 'social',
      label: t`Redes sociales`,
      icon: <ImageIcon aria-hidden="true" />,
      onPress: () => startWith(START_SIZES.social),
    },
    {
      id: 'board',
      label: t`Pizarra`,
      icon: <StickyNote aria-hidden="true" />,
      onPress: startBoard,
    },
    {
      id: 'custom',
      label: t`A medida`,
      icon: <Scaling aria-hidden="true" />,
      onPress: () => setSizing(true),
    },
  ];

  const grid = (empty: string, label = t`Archivos recientes`, limit?: number) =>
    documents === undefined ? null : visible.length === 0 ? (
      <p className="home__empty">{empty}</p>
    ) : (
      <ul className="home__grid" data-layout={layout} aria-label={label}>
        {(limit ? visible.slice(0, limit) : visible).map((entry) => (
          <RecentCard
            key={entry.key}
            entry={entry}
            when={edited(entry.updatedAt, locale)}
            open={entry.local !== undefined && currentDocument()?.id === entry.local.id}
            projects={projects}
            onAction={(action) => onCardAction(entry, action)}
          />
        ))}
      </ul>
    );

  const layoutSwitch = (
    <ToggleButtonGroup
      aria-label={t`Cómo ver los archivos`}
      className="home__layout"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[layout]}
      onSelectionChange={(keys) => {
        const [next] = keys;
        if (next !== 'grid' && next !== 'list') return;
        setLayout(next);
        localStorage.setItem(LAYOUT_KEY, next);
      }}
    >
      <ToggleButton id="grid" className="home__layout-option" aria-label={t`En cuadrícula`}>
        <LayoutGrid aria-hidden="true" />
      </ToggleButton>
      <ToggleButton id="list" className="home__layout-option" aria-label={t`En lista`}>
        <List aria-hidden="true" />
      </ToggleButton>
    </ToggleButtonGroup>
  );

  const templateGrid = (items: typeof templates, label: string) =>
    items.length === 0 ? (
      <p className="home__empty">{t`No hay plantillas con ese nombre.`}</p>
    ) : (
      <ul className="home__grid home__grid--community" aria-label={label}>
        {items.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            onOpen={() => act(() => openTemplate(template))}
          />
        ))}
      </ul>
    );

  const navItem = (next: HomeView, icon: ReactNode, label: string, count?: number) => {
    const current = view.kind === next.kind;
    return (
      <Button
        className="home__nav-item"
        data-current={current ? '' : undefined}
        aria-current={current ? 'page' : false}
        onPress={() => go(next)}
      >
        {icon}
        {label}
        {count ? <span className="home__nav-count">{count}</span> : null}
      </Button>
    );
  };

  const pinned = projects.filter((project) => project.pinned !== false);
  /** El color sale del lugar en la lista completa: el mismo en el costado y en Proyectos. */
  const toneOf = (id: string) => projects.findIndex((project) => project.id === id) % 3;
  const projectMenu = (project: Project) => (
    <MenuTrigger>
      <Button
        className="icon-button home__project-more"
        aria-label={t`Más opciones para el proyecto ${project.name}`}
      >
        <MoreHorizontal aria-hidden="true" />
      </Button>
      <Popover className="file-menu__popover" placement="bottom end">
        <Menu
          className="file-menu"
          onAction={(key) => {
            if (key === 'pin') change(() => pinProject(project.id, project.pinned === false));
            else if (key === 'rename') askRenameProject(project.id, project.name);
            else if (key === 'delete') askDeleteProject(project.id, project.name);
          }}
        >
          <MenuItem id="pin" className="file-menu__item">
            {project.pinned === false ? t`Fijar en el costado` : t`Quitar del costado`}
          </MenuItem>
          <MenuItem id="rename" className="file-menu__item">
            {t`Renombrar…`}
          </MenuItem>
          <MenuItem id="delete" className="file-menu__item">
            {t`Eliminar…`}
          </MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  );

  const searching = view.kind === 'recents' && query.trim() !== '';

  return (
    <AriaI18nProvider locale={locale}>
      <div className="home" data-busy={busy ? '' : undefined}>
        <aside className="home__sidebar" aria-label={t`Navegación del inicio`}>
          <div className="home__brand">
            <img src="/oblicua-simbolo.png" alt="" width={34} height={34} />
            <span className="home__brand-text">
              <span className="home__brand-name">Oblicua Canvas</span>
              <span className="home__brand-by">by Oblicua Core</span>
            </span>
          </div>
          <UiButton variant="primary" className="home__create" onPress={() => startWith()}>
            <Plus size={18} aria-hidden="true" />
            {t`Nuevo diseño`}
          </UiButton>
          <nav className="home__nav" aria-label={t`Secciones`}>
            {navItem({ kind: 'recents' }, <House aria-hidden="true" />, t`Inicio`)}
            {navItem({ kind: 'files' }, <FolderOpen aria-hidden="true" />, t`Mis archivos`)}
            {navItem({ kind: 'projects' }, <Layers aria-hidden="true" />, t`Proyectos`)}
            {navItem(
              { kind: 'favorites' },
              <Star aria-hidden="true" />,
              t`Favoritos`,
              counts.favorites,
            )}
            {navItem({ kind: 'community' }, <Users aria-hidden="true" />, t`Comunidad`)}
            {navItem({ kind: 'trash' }, <Trash2 aria-hidden="true" />, t`Papelera`, counts.trash)}
          </nav>

          <section className="home__projects" aria-labelledby="home-projects">
            <div className="home__projects-head">
              <h2 id="home-projects" className="home__projects-title">
                {t`Proyectos fijados`}
              </h2>
              <Button
                className="icon-button home__projects-add"
                aria-label={t`Nuevo proyecto`}
                onPress={() => askNewProject()}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
            {pinned.length === 0 ? (
              <p className="home__projects-empty">
                {projects.length === 0
                  ? t`Agrupa tus archivos en proyectos: uno por cliente, tema o equipo.`
                  : t`Fija un proyecto desde su menú, en Proyectos, para tenerlo a mano.`}
              </p>
            ) : (
              <ul className="home__projects-list">
                {pinned.map((project) => {
                  const current = view.kind === 'project' && view.id === project.id;
                  const count = counts.byProject.get(project.id) ?? 0;
                  return (
                    <li key={project.id} className="home__project">
                      <Button
                        className="home__nav-item"
                        data-current={current ? '' : undefined}
                        aria-current={current ? 'page' : false}
                        onPress={() => go({ kind: 'project', id: project.id })}
                      >
                        <Folder
                          aria-hidden="true"
                          className="home__project-icon"
                          data-tone={toneOf(project.id)}
                        />
                        <span className="home__project-name">{project.name}</span>
                        {count > 0 ? <span className="home__nav-count">{count}</span> : null}
                      </Button>
                      {projectMenu(project)}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="home__sidebar-footer">
            <Button className="home__nav-item" onPress={() => setSettings(true)}>
              <Settings aria-hidden="true" />
              {t`Configuración`}
            </Button>
            <div className="home__account">
              <AccountButton />
            </div>
          </div>
        </aside>

        <main className="home__main" ref={main}>
          <div className="home__topbar">
            <form
              className="home__search"
              onSubmit={(event) => {
                event.preventDefault();
                if (!query.trim()) return;
                const { name, size } = readIdea(query);
                act(() => newDesign(size, name || undefined));
              }}
            >
              <Search className="home__search-icon" aria-hidden="true" />
              <input
                ref={search}
                className="home__search-input"
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (view.kind !== 'recents') setView({ kind: 'recents' });
                }}
                aria-label={t`Buscar archivos y plantillas`}
                placeholder={t`Buscar archivos y plantillas`}
                autoComplete="off"
                spellCheck={false}
              />
              <span className="home__search-keys" aria-hidden="true">
                <kbd>Ctrl</kbd>
                <kbd>K</kbd>
              </span>
            </form>
            <AriaButton className="home__ai" onPress={startWithAi}>
              <Sparkles aria-hidden="true" />
              OBLICUA AI
            </AriaButton>
            <NoticesBell className="home__bell" />
          </div>

          {view.kind === 'recents' ? (
            searching ? (
              <>
                <section className="home__section" aria-labelledby="home-results">
                  <div className="home__section-head">
                    <h1 id="home-results" className="home__section-title">
                      {t`Resultados para «${query.trim()}»`}
                    </h1>
                  </div>
                  <UiButton
                    variant="primary"
                    className="home__idea"
                    onPress={() => {
                      const { name, size } = readIdea(query);
                      act(() => newDesign(size, name || undefined));
                    }}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    {guess
                      ? t`Crear «${query.trim()}» · ${guess.name} ${guess.width} × ${guess.height}`
                      : t`Crear un diseño con esta idea`}
                  </UiButton>
                </section>
                <section className="home__section" aria-labelledby="home-recents">
                  <div className="home__section-head">
                    <h2 id="home-recents" className="home__section-title">
                      {t`Archivos`}
                    </h2>
                  </div>
                  {grid(t`No hay archivos con ese nombre.`)}
                </section>
                <section className="home__section" aria-labelledby="home-templates">
                  <div className="home__section-head">
                    <h2 id="home-templates" className="home__section-title">
                      {t`Plantillas`}
                    </h2>
                  </div>
                  {templateGrid(templates, t`Plantillas de la comunidad`)}
                </section>
              </>
            ) : (
              <>
                <div className="home__hero">
                  <h1 className="home__hero-title">
                    {firstName
                      ? t`¿Qué quieres crear hoy, ${firstName}?`
                      : t`¿Qué quieres crear hoy?`}
                  </h1>
                  <UiButton variant="secondary" onPress={() => act(pickAndOpen)}>
                    <FolderOpen size={16} aria-hidden="true" />
                    {t`Abrir archivo`}
                  </UiButton>
                </div>
                <Group className="home__creates" aria-label={t`Crear`}>
                  {creates.map((item) => (
                    <Button key={item.id} className="home__create-tile" onPress={item.onPress}>
                      {item.icon}
                      <span>{item.label}</span>
                    </Button>
                  ))}
                </Group>

                <section className="home__section" aria-labelledby="home-recents">
                  <div className="home__section-head">
                    <h2 id="home-recents" className="home__section-title">
                      {t`Recientes`}
                    </h2>
                    {visible.length > 0 ? (
                      <Button className="home__more" onPress={() => go({ kind: 'files' })}>
                        {t`Ver todos`}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    ) : null}
                    {visible.length > 0 ? layoutSwitch : null}
                  </div>
                  {grid(
                    t`Todavía no hay archivos. Crea uno o empieza con una plantilla.`,
                    t`Archivos recientes`,
                    RECENT_LIMIT,
                  )}
                </section>

                <section className="home__section" aria-labelledby="home-featured">
                  <div className="home__section-head">
                    <h2 id="home-featured" className="home__section-title">
                      {t`Plantillas destacadas`}
                    </h2>
                    <Button className="home__more" onPress={() => go({ kind: 'community' })}>
                      {t`Explorar comunidad`}
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  </div>
                  {templateGrid(TEMPLATES.slice(0, 4), t`Plantillas destacadas`)}
                </section>
              </>
            )
          ) : view.kind === 'community' ? (
            <section className="home__section home__page" aria-labelledby="home-page">
              <div className="home__page-head">
                <div>
                  <h1 id="home-page" className="home__page-title">
                    {t`Comunidad`}
                  </h1>
                  <p className="home__section-note">{t`Plantillas para empezar rápido. Abrir una crea tu propia copia.`}</p>
                </div>
                <ToggleButtonGroup
                  aria-label={t`Tipo de plantilla`}
                  className="home__filter"
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={[templateKind]}
                  onSelectionChange={(keys) => {
                    const [next] = keys;
                    if (next) setTemplateKind(next as TemplateKind | 'all');
                  }}
                >
                  <ToggleButton id="all" className="home__filter-option">
                    {t`Todas`}
                  </ToggleButton>
                  <ToggleButton id="design" className="home__filter-option">
                    {t`Diseño`}
                  </ToggleButton>
                  <ToggleButton id="whiteboard" className="home__filter-option">
                    {t`Pizarra`}
                  </ToggleButton>
                </ToggleButtonGroup>
              </div>
              {templateGrid(templates, t`Plantillas de la comunidad`)}
            </section>
          ) : view.kind === 'projects' ? (
            <section className="home__section home__page" aria-labelledby="home-page">
              <div className="home__page-head">
                <div>
                  <h1 id="home-page" className="home__page-title">
                    {t`Proyectos`}
                  </h1>
                  <p className="home__section-note">{t`Agrupa tus archivos en proyectos: uno por cliente, tema o equipo.`}</p>
                </div>
                <UiButton variant="primary" onPress={() => askNewProject()}>
                  <Plus size={15} aria-hidden="true" />
                  {t`Nuevo proyecto`}
                </UiButton>
              </div>
              {projects.length === 0 ? (
                <p className="home__empty">{t`Todavía no hay proyectos.`}</p>
              ) : (
                <ul className="home__projects-grid" aria-label={t`Proyectos`}>
                  {projects.map((project) => (
                    <li key={project.id} className="home__project">
                      <Button
                        className="home__project-card"
                        onPress={() => go({ kind: 'project', id: project.id })}
                      >
                        <Folder
                          aria-hidden="true"
                          className="home__project-icon"
                          data-tone={toneOf(project.id)}
                        />
                        <span className="home__project-card-name">{project.name}</span>
                        <span className="home__section-note">
                          <Plural
                            value={counts.byProject.get(project.id) ?? 0}
                            one="# archivo"
                            other="# archivos"
                          />
                        </span>
                      </Button>
                      {projectMenu(project)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <section className="home__section home__page" aria-labelledby="home-page">
              <div className="home__page-head">
                <div>
                  <h1 id="home-page" className="home__page-title">
                    {view.kind === 'files'
                      ? t`Mis archivos`
                      : view.kind === 'favorites'
                        ? t`Favoritos`
                        : view.kind === 'trash'
                          ? t`Papelera`
                          : (currentProject?.name ?? '')}
                  </h1>
                  <p className="home__section-note">
                    {view.kind === 'files'
                      ? t`Todos tus archivos, del más reciente al más viejo.`
                      : view.kind === 'favorites'
                        ? t`Los archivos que marcaste con una estrella.`
                        : view.kind === 'trash'
                          ? t`Los archivos de la papelera se borran solos a los ${TRASH_DAYS} días.`
                          : t`Para sumar un archivo, abre su menú y elige Mover a un proyecto.`}
                  </p>
                </div>
                <div className="home__page-actions">
                  {visible.length > 0 ? layoutSwitch : null}
                  {view.kind === 'trash' && visible.length > 0 ? (
                    <UiButton
                      variant="secondary"
                      onPress={() =>
                        setConfirming({
                          title: t`¿Vaciar la papelera?`,
                          text:
                            visible.length === 1
                              ? t`Se borra para siempre el archivo de la papelera. No se puede deshacer.`
                              : t`Se borran para siempre los ${visible.length} archivos de la papelera. No se puede deshacer.`,
                          action: t`Vaciar la papelera`,
                          confirm: async () => {
                            for (const entry of visible) {
                              await deleteForever(entry).catch(() => undefined);
                            }
                            refresh();
                          },
                        })
                      }
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      {t`Vaciar la papelera`}
                    </UiButton>
                  ) : view.kind === 'project' && currentProject ? (
                    <UiButton
                      variant="primary"
                      onPress={() =>
                        act(async () => {
                          await newDesign();
                          const open = currentDocument();
                          if (open) {
                            const repository = await documentRepository();
                            await repository.setMeta(open.id, { project: currentProject.id });
                          }
                        })
                      }
                    >
                      <Plus size={15} aria-hidden="true" />
                      {t`Nuevo diseño en el proyecto`}
                    </UiButton>
                  ) : null}
                </div>
              </div>
              {grid(
                view.kind === 'files'
                  ? t`Todavía no hay archivos. Crea uno o empieza con una plantilla.`
                  : view.kind === 'favorites'
                    ? t`Todavía no hay favoritos. Abre el menú de un archivo y elige Agregar a favoritos.`
                    : view.kind === 'trash'
                      ? t`La papelera está vacía.`
                      : t`Este proyecto todavía no tiene archivos.`,
                view.kind === 'files'
                  ? t`Archivos recientes`
                  : view.kind === 'favorites'
                    ? t`Favoritos`
                    : view.kind === 'trash'
                      ? t`Archivos en la papelera`
                      : t`Archivos del proyecto`,
              )}
            </section>
          )}
          <footer className="home__footer">
            {t`Oblicua Canvas · gratis para uso personal · hecho por Oblicua Studio`}
          </footer>
        </main>

        <NameDialog request={naming} onClose={() => setNaming(undefined)} />
        <ConfirmDialog request={confirming} onClose={() => setConfirming(undefined)} />
        <SizeDialog
          open={sizing}
          onClose={() => setSizing(false)}
          onCreate={(width, height) => startWith({ name: t`Marco`, width, height })}
        />
        <SettingsDialog open={settings} onClose={() => setSettings(false)} />
      </div>
    </AriaI18nProvider>
  );
}

async function openEntry(entry: Entry): Promise<void> {
  if (entry.local) await openDocumentTarget({ kind: 'stored', id: entry.local.id });
  else if (entry.cloud) {
    await openDocumentTarget({
      kind: 'room',
      roomId: entry.cloud.roomId,
      token: entry.cloud.token,
    });
  }
}
