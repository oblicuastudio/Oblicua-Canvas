import type { ReactNode } from 'react';
import './Kbd.css';

/** Atajo de teclado mostrado como tecla. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className={'ob-kbd'}>{children}</kbd>;
}
