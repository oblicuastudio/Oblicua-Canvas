import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { ArrowRight, Check, Cloud, Link2, MoreHorizontal, Star, StickyNote } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Separator,
  SubmenuTrigger,
} from 'react-aria-components';
import { cloudThumbnail } from '../account/cloud';
import { type Entry, type Project, TRASH_DAYS } from './library';
import type { Template } from './templates';
import { loadThumbnail, onThumbnailSaved, renderFileThumbnail } from './thumbnails';

/** Miniatura de un archivo que solo está en la cuenta. */
function useCloudThumbnailUrl(roomId: string | undefined, updatedAt: number): string | undefined {
  const [url, setUrl] = useState<string>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `updatedAt` vuelve a pedir la miniatura cuando el archivo cambió.
  useEffect(() => {
    if (!roomId) return;
    let current: string | undefined;
    let cancelled = false;
    void cloudThumbnail(roomId).then((blob) => {
      if (cancelled || !blob) return;
      current = URL.createObjectURL(blob);
      setUrl(current);
    });
    return () => {
      cancelled = true;
      if (current) URL.revokeObjectURL(current);
    };
  }, [roomId, updatedAt]);
  return url;
}

/** URL de la miniatura guardada de un documento (se renueva cuando cambia su fecha). */
function useThumbnailUrl(id: string | undefined, updatedAt: number): string | undefined {
  const [url, setUrl] = useState<string>();
  // Una miniatura que se terminó de dibujar con el Inicio ya abierto.
  const [saves, setSaves] = useState(0);
  useEffect(
    () => onThumbnailSaved((saved) => saved === id && setSaves((count) => count + 1)),
    [id],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `updatedAt` y `saves` vuelven a leer la miniatura cuando cambió.
  useEffect(() => {
    if (!id) return;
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
  }, [id, updatedAt, saves]);
  return url;
}

/** Lo que se puede hacer con un archivo desde su tarjeta. */
export type CardAction =
  | { kind: 'open' }
  | { kind: 'rename'; name: string }
  | { kind: 'duplicate' }
  | { kind: 'favorite'; value: boolean }
  | { kind: 'project'; id: string | null }
  | { kind: 'new-project' }
  | { kind: 'trash' }
  | { kind: 'restore' }
  | { kind: 'delete' };

export function RecentCard({
  entry,
  when,
  open,
  projects,
  onAction,
}: {
  entry: Entry;
  when: string;
  open: boolean;
  projects: readonly Project[];
  onAction: (action: CardAction) => void;
}) {
  const { t } = useLingui();
  const name = entry.name || t`Sin título`;
  const local = useThumbnailUrl(entry.local?.id, entry.updatedAt);
  const remote = useCloudThumbnailUrl(
    entry.local ? undefined : entry.cloud?.roomId,
    entry.updatedAt,
  );
  const thumbnail = local ?? remote;
  const trashed = entry.trashedAt !== undefined;
  const [renaming, setRenaming] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  // Enter, Esc y salir del campo terminan el renombrado una sola vez.
  const settled = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  // El menú le devuelve el foco a su botón al cerrarse: el campo se enfoca después.
  useEffect(() => {
    if (!renaming) return;
    const timer = setTimeout(() => {
      field.current?.focus();
      field.current?.select();
    }, 80);
    return () => clearTimeout(timer);
  }, [renaming]);

  const daysLeft =
    entry.trashedAt === undefined
      ? 0
      : Math.max(1, Math.ceil(TRASH_DAYS - (Date.now() - entry.trashedAt) / 86_400_000));

  const preview = (
    <span className="file-card__preview">
      {thumbnail ? (
        <img src={thumbnail} alt="" draggable={false} />
      ) : (
        <span className="file-card__placeholder" aria-hidden="true">
          {[...name][0]?.toUpperCase() ?? '?'}
        </span>
      )}
      {entry.favorite && !trashed ? (
        <span className="file-card__star" aria-hidden="true">
          <Star size={13} />
        </span>
      ) : null}
    </span>
  );

  const meta = (
    <span className="file-card__meta">
      {entry.cloud ? (
        <Cloud size={12} aria-label={t`En la nube`} />
      ) : entry.local?.remote ? (
        <Link2 size={12} aria-label={t`Compartido`} />
      ) : null}
      {trashed
        ? daysLeft === 1
          ? t`En la papelera · se borra mañana`
          : t`En la papelera · se borra en ${daysLeft} días`
        : open
          ? t`Abierto · ${when}`
          : t`Editado ${when}`}
    </span>
  );

  return (
    <li className="file-card" data-trashed={trashed ? '' : undefined}>
      {renaming ? (
        <div className="file-card__open">
          {preview}
          <form
            className="file-card__info"
            onSubmit={(event) => {
              event.preventDefault();
              if (settled.current) return;
              settled.current = true;
              const value = new FormData(event.currentTarget).get('name');
              setRenaming(false);
              if (typeof value === 'string') onAction({ kind: 'rename', name: value });
              more.current?.focus();
            }}
          >
            <input
              name="name"
              className="file-card__rename"
              defaultValue={entry.name}
              aria-label={t`Nombre del archivo`}
              maxLength={200}
              ref={field}
              onBlur={(event) => event.currentTarget.form?.requestSubmit()}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                settled.current = true;
                setRenaming(false);
                more.current?.focus();
              }}
            />
            {meta}
          </form>
        </div>
      ) : (
        <Button
          className="file-card__open"
          onPress={() => (trashed ? undefined : onAction({ kind: 'open' }))}
          aria-label={trashed ? name : t`Abrir ${name}`}
        >
          {preview}
          <span className="file-card__info">
            <span className="file-card__name">{name}</span>
            {meta}
          </span>
        </Button>
      )}
      <MenuTrigger>
        <Button
          ref={more}
          className="icon-button file-card__more"
          aria-label={t`Más opciones para ${name}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
        <Popover className="file-menu__popover" placement="bottom end">
          {trashed ? (
            <Menu
              className="file-menu"
              onAction={(key) => {
                if (key === 'restore') onAction({ kind: 'restore' });
                else if (key === 'delete') onAction({ kind: 'delete' });
              }}
            >
              <MenuItem id="restore" className="file-menu__item">
                {t`Restaurar`}
              </MenuItem>
              <MenuItem id="delete" className="file-menu__item">
                {t`Eliminar para siempre…`}
              </MenuItem>
            </Menu>
          ) : (
            <Menu
              className="file-menu"
              onAction={(key) => {
                if (key === 'open') onAction({ kind: 'open' });
                else if (key === 'rename') {
                  settled.current = false;
                  setRenaming(true);
                } else if (key === 'duplicate') onAction({ kind: 'duplicate' });
                else if (key === 'favorite') onAction({ kind: 'favorite', value: !entry.favorite });
                else if (key === 'trash') onAction({ kind: 'trash' });
              }}
            >
              <MenuItem id="open" className="file-menu__item">
                {t`Abrir`}
              </MenuItem>
              <Separator className="file-menu__separator" />
              <MenuItem id="rename" className="file-menu__item">
                {t`Renombrar`}
              </MenuItem>
              <MenuItem id="duplicate" className="file-menu__item">
                {t`Duplicar`}
              </MenuItem>
              <MenuItem id="favorite" className="file-menu__item">
                {entry.favorite ? t`Quitar de favoritos` : t`Agregar a favoritos`}
              </MenuItem>
              <SubmenuTrigger>
                <MenuItem id="move" className="file-menu__item">
                  {t`Mover a un proyecto`}
                </MenuItem>
                <Popover className="file-menu__popover" placement="end top">
                  <Menu
                    className="file-menu"
                    aria-label={t`Proyectos`}
                    onAction={(key) => {
                      const id = String(key);
                      if (id === 'nuevo') onAction({ kind: 'new-project' });
                      else if (id === 'ninguno') onAction({ kind: 'project', id: null });
                      else onAction({ kind: 'project', id });
                    }}
                  >
                    {projects.map((project) => (
                      <MenuItem
                        key={project.id}
                        id={project.id}
                        className="file-menu__item"
                        textValue={project.name}
                      >
                        <span className="file-menu__label">{project.name}</span>
                        {entry.project === project.id ? (
                          <Check size={14} aria-label={t`Está acá`} />
                        ) : null}
                      </MenuItem>
                    ))}
                    {projects.length > 0 ? <Separator className="file-menu__separator" /> : null}
                    {entry.project !== undefined ? (
                      <MenuItem id="ninguno" className="file-menu__item">
                        {t`Sacar del proyecto`}
                      </MenuItem>
                    ) : null}
                    <MenuItem id="nuevo" className="file-menu__item">
                      {t`Nuevo proyecto…`}
                    </MenuItem>
                  </Menu>
                </Popover>
              </SubmenuTrigger>
              <Separator className="file-menu__separator" />
              <MenuItem id="trash" className="file-menu__item">
                {t`Mover a la papelera`}
              </MenuItem>
            </Menu>
          )}
        </Popover>
      </MenuTrigger>
    </li>
  );
}

export function TemplateCard({ template, onOpen }: { template: Template; onOpen: () => void }) {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const name = i18n._(template.name);
  const [url, setUrl] = useState<string>();
  const card = useRef<HTMLLIElement>(null);
  // La miniatura se pide recién cuando la tarjeta se ve (y de a una, ver thumbnails.ts).
  useEffect(() => {
    let cancelled = false;
    const request = () =>
      void renderFileThumbnail(template.id, template.build, () => !cancelled).then((next) => {
        if (!cancelled && next) setUrl(next);
      });
    const element = card.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      request();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver(
      (records) => {
        if (!records.some((record) => record.isIntersecting)) return;
        observer.disconnect();
        request();
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [template]);
  return (
    <li ref={card} className="file-card file-card--template">
      {/* Sin aria-label: el nombre accesible incluye lo que se ve (WCAG 2.5.3). */}
      <Button className="file-card__open" onPress={onOpen}>
        <span className="visually-hidden">{t`Usar la plantilla`} </span>
        <span className="file-card__preview" data-loading={url ? undefined : ''}>
          {url ? <img src={url} alt="" draggable={false} /> : null}
          <span className="file-card__use" aria-hidden="true">
            {t`Usar plantilla`}
            <ArrowRight size={13} />
          </span>
        </span>
        <span className="file-card__info">
          <span className="file-card__name">{name}</span>
          <span className="file-card__description">{i18n._(template.description)}</span>
          <span className="file-card__meta">
            {template.kind === 'whiteboard' ? (
              <span className="file-card__kind">
                <StickyNote size={12} aria-hidden="true" />
                {t`Pizarra`}
              </span>
            ) : null}
            {template.author}
          </span>
        </span>
      </Button>
    </li>
  );
}
