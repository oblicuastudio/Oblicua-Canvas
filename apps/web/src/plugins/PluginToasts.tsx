import { usePlugins } from './store';

/**
 * Avisos de los plugins (`oblicua.notify` y los mensajes de `closePlugin`): abajo en el centro
 * del lienzo, el de error en rojo. Cada uno se va solo.
 */
export function PluginToasts() {
  const toasts = usePlugins((state) => state.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="plugin-toasts">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="plugin-toast"
          role={toast.error ? 'alert' : 'status'}
          data-error={toast.error ? '' : undefined}
        >
          {toast.text}
        </div>
      ))}
    </div>
  );
}
