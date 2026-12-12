import { msg } from '@lingui/core/macro';
import type { Session } from '@oblicua-canvas/core';
import type { OblicuaFile } from '@oblicua-canvas/format';
import { i18n } from '@oblicua-canvas/i18n';
import type { VersionPoint, VersionStore } from '@oblicua-canvas/sync';
import { useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { useAccount } from '../account/auth';
import { localName } from '../collab/presence';
import { currentDocument, openDocumentTarget } from '../document';
import { importAssets } from '../files/files';

/**
 * Historial de versiones en el editor (ADR 0059): la ventana del historial, la de guardar un
 * punto con nombre (Ctrl/⌘+Alt+S, como en Figma) y los guardados automáticos.
 */

interface VersionsUiState {
  /** Qué ventana está abierta. */
  open: 'history' | 'save' | undefined;
  setOpen: (open: 'history' | 'save' | undefined) => void;
}

export const useVersionsUi = create<VersionsUiState>((set) => ({
  open: undefined,
  setOpen: (open) => set({ open }),
}));

/** Cada cuánto, mientras se edita, se guarda un punto automático (Figma: 30 minutos). */
export const AUTOSAVE_MS = 30 * 60 * 1000;

/** Quién guarda: el nombre de la cuenta o, sin cuenta, el de la colaboración. */
export function versionAuthor(): string {
  return useAccount.getState().profile?.name?.trim() || localName();
}

/** Los puntos del documento abierto, al día. */
export function useVersionList(store: VersionStore | undefined): VersionPoint[] {
  return useSyncExternalStore(
    (listener) => store?.onChange(listener) ?? (() => undefined),
    () => cachedList(store),
  );
}

let lastStore: VersionStore | undefined;
let lastList: VersionPoint[] = [];
let lastKey = '';
function cachedList(store: VersionStore | undefined): VersionPoint[] {
  if (!store) return EMPTY;
  const list = store.list();
  const key = JSON.stringify(list);
  if (store !== lastStore || key !== lastKey) {
    lastStore = store;
    lastKey = key;
    lastList = list;
  }
  return lastList;
}
const EMPTY: VersionPoint[] = [];

/**
 * Guardados automáticos: con el primer cambio propio después de un rato sin puntos, se guarda
 * uno con el estado de justo antes, así restaurarlo devuelve lo que había antes de esta tanda.
 */
export function useVersionAutosave(
  session: Session | undefined,
  store: VersionStore | undefined,
): void {
  useEffect(() => {
    if (!session || !store) return;
    let before = store.current();
    return session.onChange((event) => {
      // Durante un gesto se espera al final; lo ajeno solo mueve el punto de partida.
      if (event.transient) return;
      if (event.origin !== 'local' || session.readOnly) {
        before = store.current();
        return;
      }
      const latest = store.list()[0];
      if (!latest || Date.now() - latest.createdAt > AUTOSAVE_MS) {
        try {
          store.save({ auto: true, author: versionAuthor(), at: before });
        } catch (error) {
          console.error('Oblicua Canvas: no se pudo guardar la versión automática', error);
        }
      }
      before = store.current();
    });
  }, [session, store]);
}

/** Abre una copia de una versión como un documento nuevo (Duplicar, como en Figma). */
export async function duplicateVersion(file: OblicuaFile, point: VersionPoint): Promise<void> {
  const name = file.document.name;
  const label = point.name || i18n._(msg`versión`);
  const copy: OblicuaFile = {
    ...file,
    document: { ...file.document, name: i18n._(msg`${name} (${label})`) },
  };
  await openDocumentTarget({ kind: 'file', file: await importAssets(copy, undefined) });
}

/** El historial del documento abierto. */
export function currentVersions(): VersionStore | undefined {
  return currentDocument()?.versions;
}
