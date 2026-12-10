import { useLingui } from '@lingui/react/macro';
import { Kbd } from '@oblicua-canvas/ui';
import type { KeyToken } from './shortcuts';

export const isMac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Texto de cada tecla en el idioma y el sistema actuales; las acciones del puntero van como texto. */
export function useKeyLabel(): (token: KeyToken) => { text: string; key: boolean } {
  const { t } = useLingui();
  const mac = isMac();
  return (token) => {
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
}

/** Una combinación de teclas (Ctrl + Mayús + E), con cada tecla como `<kbd>`. */
export function KeyCombo({ combo, className }: { combo: readonly KeyToken[]; className?: string }) {
  const label = useKeyLabel();
  return (
    <span className={className ?? 'shortcuts__combo'}>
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
  );
}
