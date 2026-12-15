import { useLingui } from '@lingui/react/macro';
import {
  activateLocale,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblicua-canvas/i18n';
import { Button as UiButton } from '@oblicua-canvas/ui';
import { X } from 'lucide-react';
import {
  Dialog,
  Heading,
  Modal,
  ModalOverlay,
  ToggleButton,
  ToggleButtonGroup,
} from 'react-aria-components';
import { AccountButton } from '../account/AccountPanel';

/**
 * Configuración del Inicio (ADR 0079): el idioma, a la vista (son pocos), y la cuenta. Más
 * adelante suma preferencias del editor.
 */
export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useLingui();
  const locale: Locale = isLocale(i18n.locale) ? i18n.locale : 'es';
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      isDismissable
      className="shortcuts__overlay"
    >
      <Modal className="share__modal">
        <Dialog className="share">
          <header className="shortcuts__header">
            <Heading slot="title" className="shortcuts__title">
              {t`Configuración`}
            </Heading>
            <UiButton variant="ghost" onPress={onClose} aria-label={t`Cerrar`}>
              <X aria-hidden="true" />
            </UiButton>
          </header>
          <section className="settings__section">
            <h3 className="settings__title">{t`Idioma`}</h3>
            <ToggleButtonGroup
              aria-label={t`Idioma`}
              className="home__filter"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[locale]}
              onSelectionChange={(keys) => {
                const [next] = keys;
                if (typeof next !== 'string' || !isLocale(next)) return;
                rememberLocale(next);
                void activateLocale(next);
              }}
            >
              {LOCALES.map((id) => (
                <ToggleButton key={id} id={id} className="home__filter-option">
                  {LOCALE_NAMES[id]}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </section>
          <section className="settings__section">
            <h3 className="settings__title">{t`Cuenta`}</h3>
            <p className="share__text">
              {t`Con una cuenta, tus archivos se guardan en la nube y los abres desde cualquier equipo.`}
            </p>
            <AccountButton />
          </section>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
