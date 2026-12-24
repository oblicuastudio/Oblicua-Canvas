import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import {
  AudioWaveform,
  Blend,
  Blocks,
  Box,
  CalendarDays,
  CaseSensitive,
  ChartColumn,
  Contrast,
  Copy,
  Grid3x3,
  Grip,
  IdCard,
  LayoutTemplate,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  MonitorSmartphone,
  Moon,
  Paintbrush,
  PartyPopper,
  Pilcrow,
  QrCode,
  RectangleHorizontal,
  Ruler,
  ScanSearch,
  Search,
  Settings2,
  Square,
  SwatchBook,
  Table2,
  TextCursorInput,
  Type,
  Upload,
  UsersRound,
  Workflow,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Input, SearchField } from 'react-aria-components';
import { pluginActions } from '../plugins/actions';
import { type CatalogEntry, usePlugins } from '../plugins/store';
import { fold } from './words';

type Group = 'content' | 'style' | 'draw' | 'order';

/** Grupo, ícono y otras palabras para buscar cada plugin incluido. */
const INCLUDED: Record<string, readonly [Group, LucideIcon, string]> = {
  'oblicua.texto-relleno': ['content', Pilcrow, 'lorem ipsum parrafo'],
  'oblicua.datos-ejemplo': ['content', IdCard, 'contenido personas fake data usuarios'],
  'oblicua.grafico': ['content', ChartColumn, 'chart estadistica torta barras'],
  'oblicua.tabla': ['content', Table2, 'table csv planilla sheets excel'],
  'oblicua.codigo-qr': ['content', QrCode, 'qr code link'],
  'oblicua.calendario': ['content', CalendarDays, 'calendar fechas agenda'],
  'oblicua.avatares': ['content', UsersRound, 'avatar caras personas perfil faces'],
  'oblicua.wireframes': ['content', LayoutTemplate, 'wireframe esqueleto bloques kit'],
  'oblicua.botones': ['content', RectangleHorizontal, 'button buddy boton'],
  'oblicua.paleta': ['style', SwatchBook, 'palette color tonos'],
  'oblicua.degradados': ['style', Blend, 'gradient gradiente'],
  'oblicua.sombras-suaves': ['style', Square, 'shadow sombra elevacion'],
  'oblicua.escala-tipografica': ['style', Type, 'type scale tamaños letra'],
  'oblicua.modo-oscuro': ['style', Moon, 'dark mode noche invertir'],
  'oblicua.cambiar-letras': ['style', CaseSensitive, 'font fuente tipografia reemplazar'],
  'oblicua.manchas-ondas': ['draw', AudioWaveform, 'blob wave onda fondo'],
  'oblicua.patrones': ['draw', Grip, 'pattern fondo textura puntos rayas'],
  'oblicua.confeti': ['draw', PartyPopper, 'confetti fiesta papelitos'],
  'oblicua.isometrico': ['draw', Box, 'isometric 3d perspectiva'],
  'oblicua.maqueta': ['draw', MonitorSmartphone, 'mockup device celular iphone'],
  'oblicua.repetir': ['draw', Copy, 'loop copias circulo patron'],
  'oblicua.ejemplo-grilla': ['draw', Grid3x3, 'grid cuadricula'],
  'oblicua.flechas': ['draw', Workflow, 'flow arrow conectar recorrido'],
  'oblicua.medidas': ['order', Ruler, 'redlines measure cotas distancia'],
  'oblicua.contraste': ['order', Contrast, 'accesibilidad wcag contrast'],
  'oblicua.revisar-diseno': ['order', ListChecks, 'lint estilos consistencia'],
  'oblicua.elegir-parecidas': ['order', ScanSearch, 'similar seleccionar iguales'],
  'oblicua.renombrar-capas': ['order', TextCursorInput, 'rename nombres reemplazar'],
  'oblicua.ejemplo-renombrar': ['order', ListOrdered, 'rename numerar'],
  'oblicua.limpiar': ['order', Paintbrush, 'clean ocultas pixel'],
};

/** Los plugins en Recursos (ADR 0087): los incluidos y los importados, a un clic. */
export function PluginsSection({ session }: { session: Session }) {
  const { t } = useLingui();
  const catalog = usePlugins((state) => state.catalog);
  const loaded = usePlugins((state) => state.catalogLoaded);
  const running = usePlugins((state) => state.running?.manifest.id);
  const [query, setQuery] = useState('');
  useEffect(() => {
    void pluginActions.refresh();
  }, []);

  const words = fold(query.trim());
  const shown = catalog.filter(({ manifest }) =>
    fold(
      `${manifest.name} ${manifest.description ?? ''} ${INCLUDED[manifest.id]?.[2] ?? ''}`,
    ).includes(words),
  );
  const groupOf = (entry: CatalogEntry) =>
    entry.builtin ? (INCLUDED[entry.manifest.id]?.[0] ?? 'order') : 'imported';
  const groups = [
    ['imported', t`Importados`],
    ['content', t`Contenido`],
    ['style', t`Color y estilo`],
    ['draw', t`Dibujar`],
    ['order', t`Revisar y ordenar`],
  ] as const;

  return (
    <div className="resources__content">
      <SearchField
        className="resources__search"
        aria-label={t`Buscar plugins`}
        value={query}
        onChange={setQuery}
      >
        <Search aria-hidden="true" />
        <Input placeholder={t`Buscar plugins`} />
      </SearchField>
      {loaded ? null : <p className="resources__empty" role="status">{t`Cargando…`}</p>}
      {loaded && shown.length === 0 ? (
        <p className="resources__empty" role="status">{t`No hay plugins con ese nombre.`}</p>
      ) : null}
      {groups.map(([group, title]) => {
        const entries = shown.filter((entry) => groupOf(entry) === group);
        if (entries.length === 0) return null;
        return (
          <section key={group} className="resources__group">
            <h3 className="resources__title">{title}</h3>
            {entries.map(({ manifest }) => {
              const Icon = INCLUDED[manifest.id]?.[1] ?? Blocks;
              return (
                <Button
                  key={manifest.id}
                  className="resources__plugin"
                  data-running={running === manifest.id || undefined}
                  isDisabled={session.readOnly}
                  onPress={() => void pluginActions.run(manifest.id)}
                >
                  <Icon aria-hidden="true" />
                  <span className="resources__plugin-text">
                    <strong>{manifest.name}</strong>
                    {manifest.description ? <span>{manifest.description}</span> : null}
                  </span>
                </Button>
              );
            })}
          </section>
        );
      })}
      <section className="resources__group">
        <Button
          className="ob-button resources__upload"
          data-variant="secondary"
          onPress={() => void pluginActions.importFiles()}
        >
          <Upload size={14} aria-hidden="true" />
          {t`Importar un plugin`}
        </Button>
        <Button
          className="ob-button resources__upload"
          data-variant="ghost"
          onPress={() => usePlugins.getState().setManageOpen(true)}
        >
          <Settings2 size={14} aria-hidden="true" />
          {t`Administrar`}
        </Button>
      </section>
    </div>
  );
}
