import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { Button } from '@oblicua-canvas/ui';
import { X } from 'lucide-react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { useViewStore } from './canvas/view-store';
import { KeyCombo } from './KeyCombo';
import { SHORTCUT_GROUPS } from './shortcuts';

/** Diálogo con todos los atajos, armado desde la misma tabla que los atiende. */
export function ShortcutsDialog() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const open = useViewStore((state) => state.helpOpen);
  const setOpen = useViewStore((state) => state.setHelpOpen);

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
                                <KeyCombo combo={combo} className="shortcuts__keys" />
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
