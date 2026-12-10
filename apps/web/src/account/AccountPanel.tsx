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
import {
  AccountError,
  RECOVER_URL,
  SIGN_UP_URL,
  signInWithGoogle,
  signInWithPassword,
  signOut,
  useAccount,
} from './auth';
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
      <UiButton variant="secondary" className="account-button" onPress={() => open(true)}>
        <LogIn size={15} aria-hidden="true" />
        {t`Iniciar sesión`}
      </UiButton>
    );
  }
  const label = profile.name || profile.email;
  return (
    <MenuTrigger>
      <Button className="account-chip" aria-label={t`Cuenta de ${label}`}>
        {profile.avatar ? (
          <img className="account-chip__avatar" src={profile.avatar} alt="" />
        ) : (
          <span className="account-chip__avatar" aria-hidden="true">
            {[...label][0]?.toUpperCase()}
          </span>
        )}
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

/** Iniciar sesión con la cuenta de OBLICUA AI: mail y contraseña, o Google. */
export function AccountDialog() {
  const { t } = useLingui();
  const open = useAccount((state) => state.dialogOpen);
  const setOpen = useAccount((state) => state.setDialogOpen);
  const status = useAccount((state) => state.status);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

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
    const message = caught instanceof AccountError ? caught.message.toLowerCase() : '';
    if (message.includes('invalid login')) return t`El mail o la contraseña no coinciden.`;
    if (message.includes('not confirmed'))
      return t`Confirma tu mail desde el correo de OBLICUA AI.`;
    return t`No se pudo iniciar sesión. Revisa tu conexión e inténtalo de nuevo.`;
  };

  const submit = async () => {
    if (busy || email.trim() === '' || password === '') return;
    setBusy(true);
    setError(undefined);
    try {
      await signInWithPassword(email, password);
    } catch (caught) {
      setError(describe(caught));
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await signInWithGoogle();
    } catch (caught) {
      setError(describe(caught));
      setBusy(false);
    }
  };

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="share__modal">
        <Dialog className="share account-dialog">
          {({ close }) => (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {t`Iniciar sesión`}
                </Heading>
                <UiButton variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </UiButton>
              </header>
              <div className="share__section">
                <p className="share__text">
                  {t`Entra con tu cuenta de OBLICUA AI. Tus archivos se guardan en la nube y los ves en cualquier computadora; también siguen en este navegador para trabajar sin conexión.`}
                </p>
                <UiButton
                  variant="secondary"
                  className="account-dialog__google"
                  onPress={() => void google()}
                  isDisabled={busy}
                >
                  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#FFC107"
                      d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
                    />
                    <path
                      fill="#FF3D00"
                      d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
                    />
                    <path
                      fill="#4CAF50"
                      d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
                    />
                    <path
                      fill="#1976D2"
                      d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
                    />
                  </svg>
                  {t`Continuar con Google`}
                </UiButton>
                <div className="account-dialog__divider">
                  <span>{t`o con tu mail`}</span>
                </div>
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
                  autoComplete="current-password"
                  value={password}
                  disabled={busy}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {error ? (
                  <p className="web-import__error" role="alert">
                    {error}
                  </p>
                ) : null}
                <UiButton
                  variant="primary"
                  type="submit"
                  className="account-dialog__submit"
                  isDisabled={busy || email.trim() === '' || password === ''}
                >
                  {busy ? t`Entrando…` : t`Entrar`}
                </UiButton>
                <p className="account-dialog__links">
                  <a href={RECOVER_URL} target="_blank" rel="noreferrer">
                    {t`¿Olvidaste la contraseña?`}
                  </a>
                  <a href={SIGN_UP_URL} target="_blank" rel="noreferrer">
                    {t`Crear una cuenta en OBLICUA AI`}
                  </a>
                </p>
              </div>
            </form>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
