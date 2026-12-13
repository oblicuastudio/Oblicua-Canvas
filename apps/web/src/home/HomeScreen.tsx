import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { Plural, useLingui } from '@lingui/react/macro';
import {
  activateLocale,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblicua-canvas/i18n';
import type { StoredDocument } from '@oblicua-canvas/sync';
import { Select, Button as UiButton } from '@oblicua-canvas/ui';
import {
  FileUp,
  Folder,
  House,
  Monitor,
  MoreHorizontal,
  Plus,
  Presentation,
  Search,
  Smartphone,
  Sparkles,
  SquareUser,
  Star,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  I18nProvider as AriaI18nProvider,
  Button,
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
import { SYNC_URL } from '../collab/collab';
import { currentDocument, documentRepository, openDocumentTarget } from '../document';
import { pickAndOpen } from '../files/files';
import { newDesign, openTemplate, type StartSize } from './actions';
import { type CardAction, RecentCard, TemplateCard } from './HomeCards';
import { ConfirmDialog, type ConfirmRequest, NameDialog, type NameRequest } from './HomeDialogs';
import './home.css';
import { readIdea } from './idea';
import { LiveCursors } from './LiveCursors';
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
  renameEntry,
  renameProject,
  restoreFromTrash,
  setFavorite,
  TRASH_DAYS,
  useProjects,
} from './library';
import { TEMPLATES, type TemplateKind } from './templates';

const START_SIZES: readonly (StartSize & { icon: ReactNode; label: MessageDescriptor })[] = [
  {
    name: 'iPhone 17 Pro',
    width: 402,
    height: 874,
    icon: <Smartphone aria-hidden="true" />,
    label: msg`Celular`,
  },
  {
    name: 'Escritorio',
    width: 1440,
    height: 1024,
    icon: <Monitor aria-hidden="true" />,
    label: msg`Escritorio`,
  },
  {
    name: 'Diapositiva 16:9',
    width: 1920,
    height: 1080,
    icon: <Presentation aria-hidden="true" />,
    label: msg`Presentación`,
  },
  {
    name: 'Instagram (vertical)',
    width: 1080,
    height: 1350,
    icon: <SquareUser aria-hidden="true" />,
    label: msg`Publicación`,
  },
];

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
  const community = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);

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

  const languages = LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }));

  const grid = (empty: string, label = t`Archivos recientes`) =>
    documents === undefined ? null : visible.length === 0 ? (
      <p className="home__empty">{empty}</p>
    ) : (
      <ul className="home__grid" aria-label={label}>
        {visible.map((entry) => (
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

  return (
    <AriaI18nProvider locale={locale}>
      <div className="home" data-busy={busy ? '' : undefined}>
        <aside className="home__sidebar" aria-label={t`Navegación del inicio`}>
          <div className="home__brand">
            <img src="/oblicua-simbolo.png" alt="" width={32} height={32} />
            <span className="home__brand-name">
              Oblicua <strong>Canvas</strong>
            </span>
          </div>
          <UiButton
            variant="primary"
            className="home__create"
            onPress={() => act(() => newDesign())}
          >
            <Plus size={16} aria-hidden="true" />
            {t`Nuevo diseño`}
          </UiButton>
          <nav className="home__nav" aria-label={t`Secciones`}>
            <Button
              className="home__nav-item"
              data-current={view.kind === 'recents' ? '' : undefined}
              aria-current={view.kind === 'recents' ? 'page' : false}
              onPress={() => go({ kind: 'recents' })}
            >
              <House aria-hidden="true" />
              {t`Inicio`}
            </Button>
            <Button
              className="home__nav-item"
              data-current={view.kind === 'favorites' ? '' : undefined}
              aria-current={view.kind === 'favorites' ? 'page' : false}
              onPress={() => go({ kind: 'favorites' })}
            >
              <Star aria-hidden="true" />
              {t`Favoritos`}
              {counts.favorites > 0 ? (
                <span className="home__nav-count">{counts.favorites}</span>
              ) : null}
            </Button>
            <Button
              className="home__nav-item"
              onPress={() => {
                setView({ kind: 'recents' });
                requestAnimationFrame(() =>
                  community.current?.scrollIntoView({ behavior: 'smooth' }),
                );
              }}
            >
              <Sparkles aria-hidden="true" />
              {t`Comunidad`}
            </Button>
            <Button
              className="home__nav-item"
              data-current={view.kind === 'trash' ? '' : undefined}
              aria-current={view.kind === 'trash' ? 'page' : false}
              onPress={() => go({ kind: 'trash' })}
            >
              <Trash2 aria-hidden="true" />
              {t`Papelera`}
              {counts.trash > 0 ? <span className="home__nav-count">{counts.trash}</span> : null}
            </Button>
          </nav>

          <section className="home__projects" aria-labelledby="home-projects">
            <div className="home__projects-head">
              <h2 id="home-projects" className="home__projects-title">
                {t`Proyectos`}
              </h2>
              <Button
                className="icon-button home__projects-add"
                aria-label={t`Nuevo proyecto`}
                onPress={() => askNewProject()}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
            {projects.length === 0 ? (
              <p className="home__projects-empty">
                {t`Agrupa tus archivos en proyectos: uno por cliente, tema o equipo.`}
              </p>
            ) : (
              <ul className="home__projects-list">
                {projects.map((project) => {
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
                        <Folder aria-hidden="true" />
                        <span className="home__project-name">{project.name}</span>
                        {count > 0 ? <span className="home__nav-count">{count}</span> : null}
                      </Button>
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
                              if (key === 'rename') askRenameProject(project.id, project.name);
                              else if (key === 'delete') askDeleteProject(project.id, project.name);
                            }}
                          >
                            <MenuItem id="rename" className="file-menu__item">
                              {t`Renombrar…`}
                            </MenuItem>
                            <MenuItem id="delete" className="file-menu__item">
                              {t`Eliminar…`}
                            </MenuItem>
                          </Menu>
                        </Popover>
                      </MenuTrigger>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="home__sidebar-footer">
            <Button className="home__nav-item" onPress={() => act(pickAndOpen)}>
              <FileUp aria-hidden="true" />
              {t`Abrir un archivo`}
            </Button>
            <AccountButton />
            <Select
              label={t`Idioma`}
              hideLabel
              options={languages}
              value={locale}
              onChange={(next) => {
                if (!isLocale(next)) return;
                rememberLocale(next);
                void activateLocale(next);
              }}
            />
          </div>
        </aside>

        <main className="home__main" ref={main}>
          {view.kind === 'recents' ? (
            <>
              <section
                className="home-hero"
                // Con archivos, el banner se achica: lo primero son tus archivos (como en Figma).
                data-compact={entries.length > 0 ? '' : undefined}
                aria-labelledby="home-hero"
                onPointerMove={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  event.currentTarget.style.setProperty(
                    '--spot-x',
                    `${event.clientX - rect.left}px`,
                  );
                  event.currentTarget.style.setProperty(
                    '--spot-y',
                    `${event.clientY - rect.top}px`,
                  );
                }}
              >
                <div className="home-hero__spotlight" aria-hidden="true" />
                <LiveCursors className="home-hero__cursors" />
                <h1 id="home-hero" className="home-hero__title">
                  {firstName
                    ? t`¿Qué vamos a diseñar hoy, ${firstName}?`
                    : t`¿Qué vamos a diseñar hoy?`}
                </h1>
                <p className="home-hero__lead">
                  {t`Busca entre tus archivos y plantillas, o escribe una idea y la creamos al instante.`}
                </p>
                <form
                  className="home-hero__prompt"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const { name, size } = readIdea(query);
                    act(() => newDesign(size, name || undefined));
                  }}
                >
                  <Search className="home-hero__prompt-icon" aria-hidden="true" />
                  <input
                    className="home-hero__input"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={t`Buscar archivos o describir un diseño nuevo`}
                    aria-describedby="hero-hint"
                    placeholder={t`Busca tus archivos o escribe una idea: una app de delivery, un post…`}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {query.trim() ? <kbd className="home-hero__kbd">Enter</kbd> : null}
                  <UiButton
                    variant="primary"
                    type="submit"
                    className="home-hero__go"
                    data-ready={query.trim() ? '' : undefined}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    {t`Crear diseño`}
                  </UiButton>
                </form>
                <p id="hero-hint" className="home-hero__hint" aria-live="polite">
                  {guess
                    ? t`Se abre con un marco ${guess.name} · ${guess.width} × ${guess.height}`
                    : query.trim()
                      ? t`Enter crea un diseño nuevo con esa idea.`
                      : ''}
                </p>
              </section>

              <fieldset className="home-starts">
                <legend className="home-starts__label">{t`O empieza con un tamaño`}</legend>
                <Button className="home-start" onPress={() => act(() => newDesign())}>
                  <Plus aria-hidden="true" />
                  {t`En blanco`}
                </Button>
                {START_SIZES.map((size) => (
                  <Button
                    key={size.name}
                    className="home-start"
                    onPress={() => act(() => newDesign(size))}
                    aria-label={`${runtime._(size.label)} · ${size.width} × ${size.height}`}
                  >
                    {size.icon}
                    {runtime._(size.label)}
                  </Button>
                ))}
                <Button className="home-start" onPress={() => act(pickAndOpen)}>
                  <FileUp aria-hidden="true" />
                  {t`Abrir`}
                </Button>
              </fieldset>

              <section className="home__section" aria-labelledby="home-recents">
                <div className="home__section-head">
                  <h2 id="home-recents" className="home__section-title">
                    {t`Tus archivos`}
                  </h2>
                  {visible.length > 0 ? (
                    <p className="home__section-note">
                      <Plural value={visible.length} one="# archivo" other="# archivos" />
                    </p>
                  ) : null}
                </div>
                {grid(
                  query
                    ? t`No hay archivos con ese nombre.`
                    : t`Todavía no hay archivos. Crea uno o empieza con una plantilla de la comunidad.`,
                )}
              </section>

              <section
                ref={community}
                className="home__section home__community"
                aria-labelledby="home-community"
              >
                <div className="home__section-head">
                  <h2 id="home-community" className="home__section-title">
                    {t`Comunidad`}
                  </h2>
                  <p className="home__section-note">{t`Plantillas para empezar rápido. Abrir una crea tu propia copia.`}</p>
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
                {templates.length === 0 ? (
                  <p className="home__empty">{t`No hay plantillas con ese nombre.`}</p>
                ) : (
                  <ul
                    className="home__grid home__grid--community"
                    aria-label={t`Plantillas de la comunidad`}
                  >
                    {templates.map((template) => (
                      <TemplateCard
                        key={template.id}
                        template={template}
                        onOpen={() => act(() => openTemplate(template))}
                      />
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <section className="home__section home__page" aria-labelledby="home-page">
              <div className="home__page-head">
                <div>
                  <h1 id="home-page" className="home__page-title">
                    {view.kind === 'favorites'
                      ? t`Favoritos`
                      : view.kind === 'trash'
                        ? t`Papelera`
                        : (currentProject?.name ?? '')}
                  </h1>
                  <p className="home__section-note">
                    {view.kind === 'favorites'
                      ? t`Los archivos que marcaste con una estrella.`
                      : view.kind === 'trash'
                        ? t`Los archivos de la papelera se borran solos a los ${TRASH_DAYS} días.`
                        : t`Para sumar un archivo, abre su menú y elige Mover a un proyecto.`}
                  </p>
                </div>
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
              {grid(
                view.kind === 'favorites'
                  ? t`Todavía no hay favoritos. Abre el menú de un archivo y elige Agregar a favoritos.`
                  : view.kind === 'trash'
                    ? t`La papelera está vacía.`
                    : t`Este proyecto todavía no tiene archivos.`,
                view.kind === 'favorites'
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
