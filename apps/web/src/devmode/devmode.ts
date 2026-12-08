import { create } from 'zustand';

/**
 * Modo desarrollador (H22, ADR 0039), como el Dev Mode de Figma: el lienzo queda en solo lectura
 * (solo Mover, Mano y Comentar), el panel derecho pasa a Inspeccionar y, con una capa elegida,
 * el puntero mide la distancia a lo que tiene abajo. Es estado de interfaz: no va al documento.
 */
interface DevModeState {
  active: boolean;
}

export const useDevMode = create<DevModeState>(() => ({ active: false }));

export function setDevMode(active: boolean): void {
  useDevMode.setState({ active });
}

export function toggleDevMode(): void {
  setDevMode(!useDevMode.getState().active);
}
