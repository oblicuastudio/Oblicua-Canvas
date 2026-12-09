import { useLingui } from '@lingui/react/macro';
import type { PluginAccess } from '@oblicua-canvas/plugin-api';
import { Button } from '@oblicua-canvas/ui';
import { Play, Trash2, Upload, X } from 'lucide-react';
import { useRef } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { useSession } from '../document';
import { useToolStore } from '../tools';
import { pluginActions } from './actions';
import { type CatalogEntry, usePlugins } from './store';

/** Diálogo "Plugins": los instalados, con lo que pueden hacer; ejecutar, importar y quitar. */
export function PluginsDialog() {
  const { t } = useLingui();
  const open = usePlugins((state) => state.manageOpen);
  const setOpen = usePlugins((state) => state.setManageOpen);
  const catalog = usePlugins((state) => state.catalog);
  const loaded = usePlugins((state) => state.catalogLoaded);
  const dialogRef = useRef<HTMLElement>(null);
  const imported = catalog.filter((entry) => !entry.builtin);
  const readOnly = useToolStore((state) => state.readOnly);
  const canRun = useSession() !== undefined && !readOnly;

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="plugins__modal">
        <Dialog ref={dialogRef} className="plugins">
          {({ close }) => (
            <>
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {t`Plugins`}
                </Heading>
                <Button variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </Button>
              </header>
              <p className="plugins__text">
                {t`Los plugins corren aislados del editor y solo hacen lo que su manifiesto declara. Los que importás se guardan en este dispositivo.`}
              </p>
              {loaded ? (
                <ul className="plugins__list" aria-label={t`Plugins instalados`}>
                  {catalog.map((entry) => (
                    <PluginRow
                      key={entry.manifest.id}
                      entry={entry}
                      canRun={canRun}
                      onRun={close}
                      onRemoved={() => dialogRef.current?.focus()}
                    />
                  ))}
                </ul>
              ) : (
                <p className="plugins__text" role="status">
                  {t`Cargando…`}
                </p>
              )}
              {loaded && imported.length === 0 ? (
                <p className="plugins__text">{t`Todavía no importaste ningún plugin.`}</p>
              ) : null}
              <div className="plugins__footer">
                <Button onPress={() => void pluginActions.importFiles()}>
                  <Upload aria-hidden="true" />
                  {t`Importar desde archivos…`}
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function PluginRow({
  entry,
  canRun,
  onRun,
  onRemoved,
}: {
  entry: CatalogEntry;
  canRun: boolean;
  onRun: () => void;
  onRemoved: () => void;
}) {
  const { t } = useLingui();
  const { manifest, builtin } = entry;
  const name = manifest.name;
  const access: Record<PluginAccess, string> = {
    page: t`Solo la página actual`,
    document: t`Todo el documento`,
  };
  const network = manifest.network.join(', ');
  const author = manifest.author;
  const version = manifest.version;

  return (
    <li className="plugins__item">
      <div className="plugins__info">
        <p className="plugins__name">
          <strong>{name}</strong>
          <span className="plugins__version">{version}</span>
          {builtin ? <span className="plugins__badge">{t`Incluido`}</span> : null}
        </p>
        {author ? <p className="plugins__meta">{t`De ${author}`}</p> : null}
        {manifest.description ? <p className="plugins__text">{manifest.description}</p> : null}
        <dl className="plugins__facts">
          <div>
            <dt>{t`Acceso`}</dt>
            <dd>{access[manifest.access]}</dd>
          </div>
          <div>
            <dt>{t`Red`}</dt>
            <dd>{network === '' ? t`Sin acceso a la red` : network}</dd>
          </div>
        </dl>
      </div>
      <div className="plugins__actions">
        <Button
          variant="primary"
          isDisabled={!canRun}
          aria-label={t`Ejecutar ${name}`}
          onPress={() => {
            onRun();
            void pluginActions.run(manifest.id);
          }}
        >
          <Play aria-hidden="true" />
          {t`Ejecutar`}
        </Button>
        {builtin ? null : (
          <Button
            aria-label={t`Quitar ${name}`}
            onPress={() => {
              // El botón desaparece con la fila: el foco pasa al diálogo (si no, Esc no cerraría).
              onRemoved();
              void pluginActions.remove(manifest.id);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t`Quitar`}
          </Button>
        )}
      </div>
    </li>
  );
}
