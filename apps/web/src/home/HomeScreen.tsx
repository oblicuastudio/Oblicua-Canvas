import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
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
  ArrowRight,
  Clock,
  FileUp,
  Link2,
  Monitor,
  MoreHorizontal,
  Plus,
  Presentation,
  Search,
  Smartphone,
  Sparkles,
  SquareUser,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  I18nProvider as AriaI18nProvider,
  Button,
  Dialog,
  Heading,
  Input,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
  SearchField,
} from 'react-aria-components';
import { currentDocument, documentRepository, openDocumentTarget } from '../document';
import { pickAndOpen } from '../files/files';
import { deleteStoredDocument, newDesign, openTemplate, type StartSize } from './actions';
import { readIdea } from './idea';
import { TEMPLATES, type Template } from './templates';
import { loadThumbnail, renderFileThumbnail } from './thumbnails';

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
 * Pantalla de Inicio (como la de Figma): crear un archivo, los recientes de este dispositivo y,
 * abajo, la comunidad con plantillas para empezar.
 */
export function HomeScreen() {
  const { t, i18n } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const locale: Locale = isLocale(i18n.locale) ? i18n.locale : 'es';
  const [documents, setDocuments] = useState<StoredDocument[]>();
  const [query, setQuery] = useState('');
  const [idea, setIdea] = useState('');
  const guess = readIdea(idea).size;
  const [deleting, setDeleting] = useState<StoredDocument>();
  const [busy, setBusy] = useState(false);
  const community = useRef<HTMLElement>(null);
  const recents = useRef<HTMLElement>(null);

  const refresh = () => {
    void documentRepository()
      .then((repo) => repo.list())
      .then((list) => setDocuments([...list].sort((a, b) => b.updatedAt - a.updatedAt)))
      .catch(() => setDocuments([]));
  };
  useEffect(refresh, []);

  useEffect(() => {
    document.title = t`Inicio — Oblicua Canvas`;
  }, [t]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(locale);
    return (documents ?? []).filter(
      (doc) =>
        needle === '' || (doc.name || t`Sin título`).toLocaleLowerCase(locale).includes(needle),
    );
  }, [documents, query, locale, t]);

  const act = (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    void action()
      .catch((error: unknown) => console.error('Oblicua Canvas: no se pudo abrir', error))
      .finally(() => setBusy(false));
  };

  const languages = LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }));
  const deletingName = deleting?.name || t`Sin título`;

  return (
    <AriaI18nProvider locale={locale}>
      <div className="home" data-busy={busy ? '' : undefined}>
        <aside className="home__sidebar" aria-label={t`Navegación del inicio`}>
          <div className="home__brand">
            <img src="/oblicua-core-192.png" alt="" width={26} height={26} />
            <span className="home__brand-name">Oblicua Canvas</span>
          </div>
          <SearchField
            className="home__search"
            value={query}
            onChange={setQuery}
            aria-label={t`Buscar archivos`}
          >
            <Search className="home__search-icon" aria-hidden="true" />
            <Input placeholder={t`Buscar archivos`} />
          </SearchField>
          <nav className="home__nav">
            <Button
              className="home__nav-item"
              data-current=""
              onPress={() => recents.current?.scrollIntoView({ behavior: 'smooth' })}
            >
              <Clock aria-hidden="true" />
              {t`Recientes`}
            </Button>
            <Button
              className="home__nav-item"
              onPress={() => community.current?.scrollIntoView({ behavior: 'smooth' })}
            >
              <Sparkles aria-hidden="true" />
              {t`Comunidad`}
            </Button>
          </nav>
          <div className="home__sidebar-footer">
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

        <main className="home__main">
          <header className="home__topline">
            <UiButton variant="ghost" onPress={() => act(pickAndOpen)}>
              <FileUp size={15} aria-hidden="true" />
              {t`Importar`}
            </UiButton>
            <UiButton variant="secondary" onPress={() => act(() => newDesign())}>
              <Plus size={15} aria-hidden="true" />
              {t`Nuevo diseño`}
            </UiButton>
          </header>

          <section className="hero" aria-labelledby="home-hero">
            <div className="hero__glow" aria-hidden="true" />
            <h1 id="home-hero" className="hero__title">
              {t`¿Qué vamos a diseñar hoy?`}
            </h1>
            <form
              className="hero__prompt"
              onSubmit={(event) => {
                event.preventDefault();
                const { name, size } = readIdea(idea);
                act(() => newDesign(size, name || undefined));
              }}
            >
              <Sparkles className="hero__prompt-icon" aria-hidden="true" />
              <input
                className="hero__input"
                value={idea}
                onChange={(event) => setIdea(event.target.value)}
                aria-label={t`Describe lo que quieres diseñar`}
                aria-describedby="hero-hint"
                placeholder={t`Una app de delivery, una presentación, un post para Instagram…`}
                autoComplete="off"
                spellCheck={false}
              />
              <UiButton variant="primary" type="submit" className="hero__go">
                {t`Empezar`}
                <ArrowRight size={15} aria-hidden="true" />
              </UiButton>
            </form>
            <p id="hero-hint" className="hero__hint" aria-live="polite">
              {guess
                ? t`Se abre con un marco ${guess.name} · ${guess.width} × ${guess.height}`
                : t`Escribe tu idea o elige por dónde empezar.`}
            </p>
            <fieldset className="hero__chips">
              <legend className="visually-hidden">{t`Empezar con un tamaño`}</legend>
              <Button className="hero__chip" onPress={() => act(() => newDesign())}>
                <Plus aria-hidden="true" />
                {t`En blanco`}
              </Button>
              {START_SIZES.map((size) => (
                <Button
                  key={size.name}
                  className="hero__chip"
                  onPress={() => act(() => newDesign(size))}
                >
                  {size.icon}
                  {runtime._(size.label)}
                  <span className="hero__chip-size">
                    {size.width} × {size.height}
                  </span>
                </Button>
              ))}
            </fieldset>
          </section>

          <section ref={recents} className="home__section" aria-labelledby="home-recents">
            <h2 id="home-recents" className="home__section-title">
              {t`Recientes`}
            </h2>
            {documents === undefined ? null : visible.length === 0 ? (
              <p className="home__empty">
                {query
                  ? t`No hay archivos con ese nombre.`
                  : t`Todavía no hay archivos. Crea uno o empieza con una plantilla de la comunidad.`}
              </p>
            ) : (
              <ul className="home__grid" aria-label={t`Archivos recientes`}>
                {visible.map((doc) => (
                  <RecentCard
                    key={doc.id}
                    doc={doc}
                    when={edited(doc.updatedAt, locale)}
                    open={currentDocument()?.id === doc.id}
                    onOpen={() => act(() => openStored(doc.id))}
                    onDelete={() => setDeleting(doc)}
                  />
                ))}
              </ul>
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
            </div>
            <ul
              className="home__grid home__grid--community"
              aria-label={t`Plantillas de la comunidad`}
            >
              {TEMPLATES.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onOpen={() => act(() => openTemplate(template))}
                />
              ))}
            </ul>
          </section>
        </main>

        <ModalOverlay
          isOpen={deleting !== undefined}
          onOpenChange={(isOpen) => !isOpen && setDeleting(undefined)}
          isDismissable
          className="shortcuts__overlay"
        >
          <Modal className="share__modal">
            <Dialog className="share" role="alertdialog">
              {({ close }) => (
                <>
                  <Heading slot="title" className="shortcuts__title">
                    {t`¿Eliminar el archivo?`}
                  </Heading>
                  <p className="share__text">
                    {t`«${deletingName}» se borra de este dispositivo y no se puede recuperar. Si está compartido, la copia del servidor sigue disponible con su enlace.`}
                  </p>
                  <div className="home__dialog-actions">
                    <UiButton variant="secondary" onPress={close}>
                      {t`Cancelar`}
                    </UiButton>
                    <UiButton
                      variant="primary"
                      className="home__danger"
                      onPress={() => {
                        const doc = deleting;
                        close();
                        if (doc) void deleteStoredDocument(doc.id).finally(refresh);
                      }}
                    >
                      {t`Eliminar`}
                    </UiButton>
                  </div>
                </>
              )}
            </Dialog>
          </Modal>
        </ModalOverlay>
      </div>
    </AriaI18nProvider>
  );
}

async function openStored(id: string): Promise<void> {
  await openDocumentTarget({ kind: 'stored', id });
}

/** URL de la miniatura guardada de un documento (se renueva cuando cambia su fecha). */
function useThumbnailUrl(id: string, updatedAt: number): string | undefined {
  const [url, setUrl] = useState<string>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `updatedAt` vuelve a leer la miniatura cuando el documento cambió.
  useEffect(() => {
    let current: string | undefined;
    let cancelled = false;
    void loadThumbnail(id).then((blob) => {
      if (cancelled || !blob) return;
      current = URL.createObjectURL(blob);
      setUrl(current);
    });
    return () => {
      cancelled = true;
      if (current) URL.revokeObjectURL(current);
    };
  }, [id, updatedAt]);
  return url;
}

function RecentCard({
  doc,
  when,
  open,
  onOpen,
  onDelete,
}: {
  doc: StoredDocument;
  when: string;
  open: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const { t } = useLingui();
  const name = doc.name || t`Sin título`;
  const thumbnail = useThumbnailUrl(doc.id, doc.updatedAt);
  return (
    <li className="file-card">
      <Button className="file-card__open" onPress={onOpen} aria-label={t`Abrir ${name}`}>
        <span className="file-card__preview">
          {thumbnail ? (
            <img src={thumbnail} alt="" draggable={false} />
          ) : (
            <span className="file-card__placeholder" aria-hidden="true">
              {[...name][0]?.toUpperCase() ?? '?'}
            </span>
          )}
        </span>
        <span className="file-card__info">
          <span className="file-card__name">{name}</span>
          <span className="file-card__meta">
            {doc.remote ? <Link2 size={12} aria-label={t`Compartido`} /> : null}
            {open ? t`Abierto · ${when}` : t`Editado ${when}`}
          </span>
        </span>
      </Button>
      <MenuTrigger>
        <Button className="icon-button file-card__more" aria-label={t`Más opciones para ${name}`}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
        <Popover className="file-menu__popover" placement="bottom end">
          <Menu
            className="file-menu"
            onAction={(key) => {
              if (key === 'open') onOpen();
              else if (key === 'delete') onDelete();
            }}
          >
            <MenuItem id="open" className="file-menu__item">
              {t`Abrir`}
            </MenuItem>
            <MenuItem id="delete" className="file-menu__item">
              {t`Eliminar…`}
            </MenuItem>
          </Menu>
        </Popover>
      </MenuTrigger>
    </li>
  );
}

function TemplateCard({ template, onOpen }: { template: Template; onOpen: () => void }) {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const name = i18n._(template.name);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void renderFileThumbnail(template.id, template.build).then((next) => {
      if (!cancelled) setUrl(next);
    });
    return () => {
      cancelled = true;
    };
  }, [template]);
  return (
    <li className="file-card file-card--template">
      <Button
        className="file-card__open"
        onPress={onOpen}
        aria-label={t`Usar la plantilla ${name}`}
      >
        <span className="file-card__preview" data-loading={url ? undefined : ''}>
          {url ? <img src={url} alt="" draggable={false} /> : null}
        </span>
        <span className="file-card__info">
          <span className="file-card__name">{name}</span>
          <span className="file-card__description">{i18n._(template.description)}</span>
          <span className="file-card__meta">{template.author}</span>
        </span>
      </Button>
    </li>
  );
}
