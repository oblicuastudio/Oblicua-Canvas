import { useLingui } from '@lingui/react/macro';
import { Button as UiButton } from '@oblicua-canvas/ui';
import { useEffect, useState } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';

/** Pedido de un nombre: crear o renombrar un proyecto. */
export interface NameRequest {
  title: string;
  label: string;
  action: string;
  initial: string;
  submit: (name: string) => Promise<unknown>;
}

/** Ventana con un campo de nombre (Enter acepta, Esc cancela). */
export function NameDialog({
  request,
  onClose,
}: {
  request: NameRequest | undefined;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setName(request?.initial ?? '');
    setBusy(false);
  }, [request]);
  return (
    <ModalOverlay
      isOpen={request !== undefined}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      isDismissable
      className="shortcuts__overlay"
    >
      <Modal className="share__modal">
        <Dialog className="share">
          <form
            className="home__name-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!request || !name.trim() || busy) return;
              setBusy(true);
              void request
                .submit(name)
                .then(onClose)
                .catch((error: unknown) => {
                  console.error('Oblicua Canvas: no se pudo guardar el nombre', error);
                  setBusy(false);
                });
            }}
          >
            <Heading slot="title" className="shortcuts__title">
              {request?.title}
            </Heading>
            <label className="share__link-label" htmlFor="home-name">
              {request?.label}
            </label>
            <input
              id="home-name"
              className="share__link-input"
              type="text"
              value={name}
              maxLength={200}
              disabled={busy}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="home__dialog-actions">
              <UiButton variant="secondary" onPress={onClose}>
                {t`Cancelar`}
              </UiButton>
              <UiButton variant="primary" type="submit" isDisabled={!name.trim() || busy}>
                {request?.action}
              </UiButton>
            </div>
          </form>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Pedido de confirmación de algo que no se puede deshacer. */
export interface ConfirmRequest {
  title: string;
  text: string;
  action: string;
  confirm: () => Promise<unknown>;
}

export function ConfirmDialog({
  request,
  onClose,
}: {
  request: ConfirmRequest | undefined;
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <ModalOverlay
      isOpen={request !== undefined}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      isDismissable
      className="shortcuts__overlay"
    >
      <Modal className="share__modal">
        <Dialog className="share" role="alertdialog">
          <Heading slot="title" className="shortcuts__title">
            {request?.title}
          </Heading>
          <p className="share__text">{request?.text}</p>
          <div className="home__dialog-actions">
            <UiButton variant="secondary" onPress={onClose}>
              {t`Cancelar`}
            </UiButton>
            <UiButton
              variant="primary"
              className="home__danger"
              onPress={() => {
                const current = request;
                onClose();
                void current?.confirm().catch((error: unknown) => {
                  console.error('Oblicua Canvas: no se pudo completar', error);
                });
              }}
            >
              {request?.action}
            </UiButton>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** "A medida": pide el ancho y el alto del primer marco (Enter acepta, Esc cancela). */
export function SizeDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (width: number, height: number) => void;
}) {
  const { t } = useLingui();
  const [width, setWidth] = useState('1280');
  const [height, setHeight] = useState('800');
  const w = Math.round(Number(width));
  const h = Math.round(Number(height));
  const valid = w >= 1 && h >= 1 && w <= 20_000 && h <= 20_000;
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      isDismissable
      className="shortcuts__overlay"
    >
      <Modal className="share__modal">
        <Dialog className="share">
          <form
            className="home__name-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!valid) return;
              onClose();
              onCreate(w, h);
            }}
          >
            <Heading slot="title" className="shortcuts__title">
              {t`Tamaño a medida`}
            </Heading>
            <div className="home__size-fields">
              <label className="share__link-label">
                {t`Ancho (px)`}
                <input
                  className="share__link-input"
                  type="number"
                  min={1}
                  max={20000}
                  value={width}
                  autoFocus
                  onChange={(event) => setWidth(event.target.value)}
                />
              </label>
              <label className="share__link-label">
                {t`Alto (px)`}
                <input
                  className="share__link-input"
                  type="number"
                  min={1}
                  max={20000}
                  value={height}
                  onChange={(event) => setHeight(event.target.value)}
                />
              </label>
            </div>
            <div className="home__dialog-actions">
              <UiButton variant="secondary" onPress={onClose}>
                {t`Cancelar`}
              </UiButton>
              <UiButton variant="primary" type="submit" isDisabled={!valid}>
                {t`Crear`}
              </UiButton>
            </div>
          </form>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
