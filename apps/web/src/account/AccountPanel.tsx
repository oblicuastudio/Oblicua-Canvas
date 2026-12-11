import { useLingui } from '@lingui/react/macro';
import { Button as UiButton } from '@oblicua-canvas/ui';
import { Cloud, LoaderCircle, LogIn, LogOut, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
} from 'react-aria-components';
import { AccountError, signIn, signOut, signUp, useAccount } from './auth';
import { useCloud } from './cloud';

/** La cuenta en el costado del Inicio: "Iniciar sesión", o quién sos y cómo salir. */
export function AccountButton() {
  const { t } = useLingui();
  const status = useAccount((state) => state.status);
  const profile = useAccount((state) => state.profile);
  const uploading = useCloud((state) => state.uploading);
  const open = useAccount((state) => state.setDialogOpen);

  if (status === 'loading') return null;
  if (status === 'signed-out' || !profile) {
    return (
      <UiButton
        variant="secondary"
        className="account-button"
        onPress={() => open(true, 'sign-in')}
      >
        <LogIn size={15} aria-hidden="true" />
        {t`Iniciar sesión`}
      </UiButton>
    );
  }
  const label = profile.name || profile.email;
  return (
    <MenuTrigger>
      <Button className="account-chip" aria-label={t`Cuenta de ${label}`}>
        <span className="account-chip__avatar" aria-hidden="true">
          {[...label][0]?.toUpperCase()}
        </span>
        <span className="account-chip__text">
          <span className="account-chip__name">{label}</span>
          <span className="account-chip__state">
            {uploading ? (
              <>
                <LoaderCircle size={11} aria-hidden="true" className="web-import__spinner" />
                {t`Subiendo a la nube…`}
              </>
            ) : (
              <>
                <Cloud size={11} aria-hidden="true" />
                {t`Tus archivos están en la nube`}
              </>
            )}
          </span>
        </span>
      </Button>
      <Popover className="file-menu__popover" placement="top start">
        <Menu
          className="file-menu"
          onAction={(key) => {
            if (key === 'sign-out') void signOut();
          }}
        >
          <MenuItem id="sign-out" className="file-menu__item">
            <LogOut size={14} aria-hidden="true" />
            {t`Cerrar sesión`}
          </MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

/** Entrar o crear una cuenta de Oblicua Canvas, con mail y contraseña. */
export function AccountDialog() {
  const { t } = useLingui();
  const open = useAccount((state) => state.dialogOpen);
  const mode = useAccount((state) => state.dialogMode);
  const setOpen = useAccount((state) => state.setDialogOpen);
  const status = useAccount((state) => state.status);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const creating = mode === 'sign-up';

  useEffect(() => {
    if (status === 'signed-in') setOpen(false);
  }, [status, setOpen]);
  useEffect(() => {
    if (!open) {
      setPassword('');
      setError(undefined);
      setBusy(false);
    }
  }, [open]);

  const describe = (caught: unknown) => {
    const status = caught instanceof AccountError ? caught.status : -1;
    if (status === 0) return t`No se pudo conectar con el servidor. Revisa tu conexión.`;
    if (status === 409) return t`Ya hay una cuenta con ese mail. Entra con tu contraseña.`;
    if (status === 401) return t`El mail o la contraseña no coinciden.`;
    if (status === 429) return t`Demasiados intentos. Prueba de nuevo en unos minutos.`;
    if (status === 400 && creating) {
      return t`Revisa el mail y usa una contraseña de al menos 8 caracteres.`;
    }
    return t`No se pudo completar. Inténtalo de nuevo.`;
  };

  const ready = email.trim() !== '' && password.length >= (creating ? 8 : 1);

  const submit = async () => {
    if (busy || !ready) return;
    setBusy(true);
    setError(undefined);
    try {
      if (creating) await signUp(email, password, name);
      else await signIn(email, password);
    } catch (caught) {
      setError(describe(caught));
      setBusy(false);
    }
  };

  const switchMode = () => {
    setError(undefined);
    setOpen(true, creating ? 'sign-in' : 'sign-up');
  };

  const title = creating ? t`Crear una cuenta` : t`Iniciar sesión`;

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="share__modal">
        <Dialog className="share account-dialog" aria-label={title}>
          {({ close }) => (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {title}
                </Heading>
                <UiButton variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </UiButton>
              </header>
              <div className="share__section">
                <p className="share__text">
                  {creating
                    ? t`Con una cuenta de Oblicua Canvas tus archivos se guardan en la nube y los ves en cualquier computadora. También siguen en este navegador para trabajar sin conexión.`
                    : t`Entra con tu cuenta de Oblicua Canvas para ver tus archivos en cualquier computadora.`}
                </p>
                {creating ? (
                  <>
                    <label className="share__link-label" htmlFor="account-name">
                      {t`Nombre`}
                    </label>
                    <input
                      id="account-name"
                      className="share__link-input account-dialog__input"
                      type="text"
                      autoComplete="name"
                      value={name}
                      disabled={busy}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </>
                ) : null}
                <label className="share__link-label" htmlFor="account-email">
                  {t`Mail`}
                </label>
                <input
                  id="account-email"
                  className="share__link-input account-dialog__input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  disabled={busy}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <label className="share__link-label" htmlFor="account-password">
                  {t`Contraseña`}
                </label>
                <input
                  id="account-password"
                  className="share__link-input account-dialog__input"
                  type="password"
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  value={password}
                  disabled={busy}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {creating ? (
                  <p className="account-dialog__hint">
                    {t`Al menos 8 caracteres. Guárdala bien: por ahora no se puede recuperar.`}
                  </p>
                ) : null}
                {error ? (
                  <p className="web-import__error" role="alert">
                    {error}
                  </p>
                ) : null}
                <UiButton
                  variant="primary"
                  type="submit"
                  className="account-dialog__submit"
                  isDisabled={busy || !ready}
                >
                  {busy
                    ? creating
                      ? t`Creando la cuenta…`
                      : t`Entrando…`
                    : creating
                      ? t`Crear cuenta`
                      : t`Entrar`}
                </UiButton>
                <p className="account-dialog__switch">
                  {creating ? t`¿Ya tienes cuenta?` : t`¿No tienes cuenta?`}{' '}
                  <Button className="account-dialog__link" onPress={switchMode}>
                    {creating ? t`Iniciar sesión` : t`Crear una cuenta`}
                  </Button>
                </p>
              </div>
            </form>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
