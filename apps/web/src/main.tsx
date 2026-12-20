import '@oblicua-canvas/ui/styles.css';
import './app.css';
import { activateLocale, detectLocale } from '@oblicua-canvas/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startAccount } from './account/auth';
import { startCloud } from './account/cloud';
import { startNotices } from './account/notices';
import { exposeCapture } from './capture';
import { watchForNewVersion } from './recovery';

async function start(): Promise<void> {
  watchForNewVersion();
  exposeCapture();
  await activateLocale(detectLocale());
  // La cuenta (H38) se lee en segundo plano: la interfaz no la espera.
  startCloud();
  startNotices();
  void startAccount().catch((error: unknown) => {
    console.error('Oblicua Canvas: no se pudo leer la sesión', error);
  });
  const container = document.getElementById('root');
  if (!container) throw new Error('Falta el elemento #root en index.html');
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
