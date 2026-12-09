import type { Session } from '@oblicua-canvas/core';
import { useEffect } from 'react';
import { pluginActions } from './actions';
import { PluginPanel } from './PluginPanel';
import { PluginsDialog } from './PluginsDialog';
import { PluginToasts } from './PluginToasts';

/**
 * Lo que los plugins muestran sobre el editor: su ventana, los avisos y el diálogo de
 * administración. Al cambiar de documento, el plugin que corría se cierra.
 */
export function PluginsHost({ session }: { session: Session | undefined }) {
  useEffect(() => {
    if (!session) return;
    return () => pluginActions.stop();
  }, [session]);
  return (
    <>
      <PluginPanel />
      <PluginToasts />
      <PluginsDialog />
    </>
  );
}
