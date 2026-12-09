import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { Button, Kbd } from '@oblicua-canvas/ui';
import { X } from 'lucide-react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { useViewStore } from './canvas/view-store';
import { type KeyToken, SHORTCUT_GROUPS } from './shortcuts';

const isMac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Diálogo con todos los atajos, armado desde la misma tabla que los atiende. */
export function ShortcutsDialog() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const open = useViewStore((state) => state.helpOpen);
  const setOpen = useViewStore((state) => state.setHelpOpen);
  const mac = isMac();

  /** Teclas con nombre propio en cada idioma; las acciones del puntero van como texto. */
  const label = (token: KeyToken): { text: string; key: boolean } => {
    switch (token) {
      case 'mod':
        return { text: mac ? '⌘' : 'Ctrl', key: true };
      case 'alt':
        return { text: mac ? '⌥' : 'Alt', key: true };
      case 'shift':
        return { text: t`Mayús`, key: true };
      case 'space':
        return { text: t`Espacio`, key: true };
      case 'delete':
        return { text: t`Supr`, key: true };
      case 'arrows':
        return { text: t`Flechas`, key: true };
      case 'enter':
        return { text: 'Enter', key: true };
      case 'tab':
        return { text: 'Tab', key: true };
      case 'esc':
        return { text: 'Esc', key: true };
      case 'drag':
        return { text: t`arrastrar`, key: false };
      case 'click':
        return { text: t`clic`, key: false };
      case 'wheel':
        return { text: t`rueda`, key: false };
      default:
        return { text: token, key: true };
    }
  };

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="shortcuts__modal">
        <Dialog className="shortcuts">
          {({ close }) => (
            <>
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {t`Atajos de teclado`}
                </Heading>
                <Button variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </Button>
              </header>
              <div className="shortcuts__groups">
                {SHORTCUT_GROUPS.map((group) => (
                  <section key={group.title.id} className="shortcuts__group">
                    <h3>{i18n._(group.title)}</h3>
                    <dl>
                      {group.entries.map((entry) => (
                        <div key={entry.label.id} className="shortcuts__entry">
                          <dt>{i18n._(entry.label)}</dt>
                          <dd>
                            {entry.keys.map((combo, i) => (
                              <span key={combo.join('+')} className="shortcuts__combo">
                                {i > 0 ? <span className="shortcuts__or">{t`o`}</span> : null}
                                {combo.map((token, j) => {
                                  const { text, key } = label(token);
                                  return key ? (
                                    // biome-ignore lint/suspicious/noArrayIndexKey: una combinación puede repetir una tecla (clic, clic).
                                    <Kbd key={j}>{text}</Kbd>
                                  ) : (
                                    // biome-ignore lint/suspicious/noArrayIndexKey: idem.
                                    <span key={j} className="shortcuts__action">
                                      {text}
                                    </span>
                                  );
                                })}
                              </span>
                            ))}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
