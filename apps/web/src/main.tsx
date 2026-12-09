import '@oblicua-canvas/ui/styles.css';
import './app.css';
import { activateLocale, detectLocale } from '@oblicua-canvas/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

async function start(): Promise<void> {
  await activateLocale(detectLocale());
  const container = document.getElementById('root');
  if (!container) throw new Error('Falta el elemento #root en index.html');
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
