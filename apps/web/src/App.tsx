import { I18nProvider as LinguiProvider, useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  activateLocale,
  i18n,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  rememberLocale,
} from '@oblik/i18n';
import { EmptyState, Panel, Select, ToolRail } from '@oblik/ui';
import { Layers, PencilRuler, SlidersHorizontal } from 'lucide-react';
import { useEffect } from 'react';
import { I18nProvider as AriaI18nProvider } from 'react-aria-components';
import { useToolShortcuts } from './shortcuts';
import { TOOLS, useToolStore } from './tools';

export function App() {
  return (
    <LinguiProvider i18n={i18n}>
      <Editor />
    </LinguiProvider>
  );
}

function Editor() {
  const { t, i18n: active } = useLingui();
  const locale: Locale = isLocale(active.locale) ? active.locale : 'es';

  useToolShortcuts();

  useEffect(() => {
    document.title = t`Sin título — Oblik`;
  }, [t]);

  return (
    <AriaI18nProvider locale={locale}>
      <div className="editor">
        <TopBar locale={locale} />
        <Tools />
        <Panel title={t`Capas`} className="editor__layers">
          <EmptyState
            icon={<Layers />}
            title={t`El documento está vacío`}
            description={t`Las capas que crees aparecerán aquí.`}
          />
        </Panel>
        <main className="editor__canvas" aria-label={t`Lienzo`}>
          <EmptyState
            icon={<PencilRuler />}
            title={t`Lienzo en construcción`}
            description={t`El dibujo sobre el lienzo llega en el hito H3.`}
          />
        </main>
        <Panel title={t`Propiedades`} className="editor__properties">
          <EmptyState
            icon={<SlidersHorizontal />}
            title={t`Nada seleccionado`}
            description={t`Selecciona una capa para ver y editar sus propiedades.`}
          />
        </Panel>
        <StatusBar />
      </div>
    </AriaI18nProvider>
  );
}

function TopBar({ locale }: { locale: Locale }) {
  const { t } = useLingui();
  const languages = LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }));

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <img src="/oblicua-core-192.png" alt="" width={22} height={22} />
        <h1 className="topbar__name">Oblik</h1>
      </div>
      <p className="topbar__document">{t`Sin título`}</p>
      <div className="topbar__actions">
        <Select
          label={t`Idioma`}
          hideLabel
          options={languages}
          value={locale}
          onChange={async (next) => {
            await activateLocale(next);
            rememberLocale(next);
          }}
        />
      </div>
    </header>
  );
}

function Tools() {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const setActive = useToolStore((state) => state.setActive);

  const items = TOOLS.map(({ id, label, shortcut, Icon }) => ({
    id,
    label: runtime._(label),
    shortcut,
    icon: <Icon aria-hidden="true" />,
  }));

  return (
    <nav className="editor__rail" aria-label={t`Herramientas del lienzo`}>
      <ToolRail
        label={t`Herramientas`}
        groupLabel={t`Herramienta activa`}
        items={items}
        selected={active}
        onSelect={setActive}
      />
    </nav>
  );
}

function StatusBar() {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const active = useToolStore((state) => state.active);
  const tool = TOOLS.find((candidate) => candidate.id === active);
  const toolName = tool ? runtime._(tool.label) : '';

  return (
    <footer className="statusbar">
      <span aria-live="polite">{t`Herramienta: ${toolName}`}</span>
      <span>{t`Versión de desarrollo`}</span>
    </footer>
  );
}
