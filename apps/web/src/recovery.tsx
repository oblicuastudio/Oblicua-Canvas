import { useLingui } from '@lingui/react/macro';
import { Button } from '@oblicua-canvas/ui';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { currentDocument } from './document';

/**
 * Para que Canvas no quede roto (ADR 0083): si se publicó una versión nueva con la pestaña
 * abierta, se recarga sola; y si algo falla al dibujar la interfaz, se ofrece seguir.
 */

/** Guarda lo pendiente en el dispositivo antes de recargar. */
async function saveAndReload(): Promise<void> {
  const saved = currentDocument()?.persistence?.flush() ?? Promise.resolve();
  // Guardar tarda milisegundos; si se traba, igual se recarga.
  await Promise.race([
    saved.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  window.location.reload();
}

/** El archivo principal que pide un `index.html`: cambia con cada versión publicada. */
export function entryOf(html: string): string | undefined {
  return /<script[^>]+src="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1];
}

async function isOutdated(): Promise<boolean> {
  try {
    const response = await fetch('/', { cache: 'no-store' });
    const published = response.ok ? entryOf(await response.text()) : undefined;
    const running = entryOf(document.documentElement.outerHTML);
    return published !== undefined && running !== undefined && published !== running;
  } catch {
    // Sin conexión: recargar dejaría sin nada.
    return false;
  }
}

/**
 * Cada publicación cambia los nombres de los archivos: una pestaña abierta desde antes no
 * encuentra las partes que se cargan después. Vite avisa con `vite:preloadError`.
 */
export function watchForNewVersion(): void {
  let checking = false;
  window.addEventListener('vite:preloadError', () => {
    if (checking) return;
    checking = true;
    void isOutdated().then((outdated) => {
      if (outdated) void saveAndReload();
      else checking = false;
    });
  });
}

interface BoundaryState {
  failed: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Oblicua Canvas: falló la interfaz', error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.failed ? <Failure /> : this.props.children;
  }
}

function Failure() {
  const { t } = useLingui();
  return (
    <main className="failure" role="alert">
      <img src="/oblicua-simbolo.png" alt="" width={48} height={48} />
      <h1 className="failure__title">{t`Algo falló en Canvas`}</h1>
      <p className="failure__text">
        {t`Tu trabajo está guardado en este dispositivo. Recarga para seguir donde estabas.`}
      </p>
      <div className="failure__actions">
        <Button variant="primary" onPress={() => void saveAndReload()}>
          {t`Recargar`}
        </Button>
        <Button variant="secondary" onPress={() => window.location.assign('/')}>
          {t`Ir al inicio`}
        </Button>
      </div>
    </main>
  );
}
