import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import { Button } from '@oblicua-canvas/ui';
import { Globe, LoaderCircle, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { IconChoice } from '../panels/properties/IconChoice';
import {
  IMPORT_WIDTHS,
  type ImportWidth,
  importWebPage,
  useWebImport,
  WebImportError,
} from './actions';

/**
 * Diálogo "Importar una página web" (H37, ADR 0053): la dirección y el ancho de la ventana.
 * La página aparece como un marco nuevo a la derecha de lo que ya hay.
 */
export function WebImportDialog({ session }: { session: Session | undefined }) {
  const { t } = useLingui();
  const open = useWebImport((state) => state.open);
  const setOpen = useWebImport((state) => state.setOpen);
  const [address, setAddress] = useState('');
  const [width, setWidth] = useState<ImportWidth>('desktop');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const abort = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    if (!open) {
      abort.current?.abort();
      abort.current = undefined;
      setBusy(false);
      setError(undefined);
    }
  }, [open]);

  const submit = async () => {
    if (!session || busy || address.trim() === '') return;
    setBusy(true);
    setError(undefined);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const frame = await importWebPage(session, address, IMPORT_WIDTHS[width], controller.signal);
      if (controller.signal.aborted || frame === undefined) return;
      setOpen(false);
      // Un cuadro después, cuando el lienzo ya tiene el marco nuevo.
      requestAnimationFrame(() => useViewStore.getState().controller?.zoom('fit-selection'));
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(
        caught instanceof WebImportError ? caught.message : t`No se pudo importar la página`,
      );
    } finally {
      if (abort.current === controller) abort.current = undefined;
      setBusy(false);
    }
  };

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="share__modal">
        <Dialog className="share web-import">
          {({ close }) => (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {t`Importar una página web`}
                </Heading>
                <Button variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </Button>
              </header>
              <div className="share__section">
                <p className="share__text">
                  {t`La página se abre en el servidor de Oblicua Canvas y llega como capas editables: secciones, textos, imágenes e íconos.`}
                </p>
                <label className="share__link-label" htmlFor="web-import-url">
                  {t`Dirección`}
                </label>
                <div className="web-import__field">
                  <Globe size={14} aria-hidden="true" />
                  <input
                    id="web-import-url"
                    className="share__link-input web-import__input"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    spellCheck={false}
                    placeholder="https://"
                    value={address}
                    disabled={busy}
                    onChange={(event) => setAddress(event.target.value)}
                    // biome-ignore lint/a11y/noAutofocus: el diálogo existe para escribir la dirección.
                    autoFocus
                  />
                </div>
                <div className="web-import__widths">
                  <span className="share__link-label">{t`Ancho`}</span>
                  <IconChoice
                    label={t`Ancho de la página`}
                    value={width}
                    onChange={setWidth}
                    options={[
                      {
                        id: 'desktop',
                        label: t`Escritorio (1440)`,
                        icon: <Monitor size={14} aria-hidden="true" />,
                      },
                      {
                        id: 'tablet',
                        label: t`Tableta (768)`,
                        icon: <Tablet size={14} aria-hidden="true" />,
                      },
                      {
                        id: 'mobile',
                        label: t`Celular (390)`,
                        icon: <Smartphone size={14} aria-hidden="true" />,
                      },
                    ]}
                  />
                  <span className="web-import__px">{IMPORT_WIDTHS[width]} px</span>
                </div>
                {error ? (
                  <p className="web-import__error" role="alert">
                    {error}
                  </p>
                ) : null}
                {busy ? (
                  <p className="web-import__status" role="status">
                    <LoaderCircle size={14} aria-hidden="true" className="web-import__spinner" />
                    {t`Abriendo la página y convirtiéndola en capas… Puede tardar hasta un minuto.`}
                  </p>
                ) : null}
                <div className="web-import__actions">
                  <Button variant="ghost" onPress={close}>
                    {t`Cancelar`}
                  </Button>
                  <Button
                    variant="primary"
                    type="submit"
                    isDisabled={busy || !session || address.trim() === ''}
                  >
                    {busy ? t`Importando…` : t`Importar`}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
