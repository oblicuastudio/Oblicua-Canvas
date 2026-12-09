import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import { createNode, type Session, updateNodes } from '@oblicua-canvas/core';
import { visibleRect } from '@oblicua-canvas/renderer/camera';
import {
  ChevronRight,
  Monitor,
  Presentation,
  RectangleHorizontal,
  RectangleVertical,
  Smartphone,
  Sparkles,
  StickyNote,
  Tablet,
  Watch,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from 'react-aria-components';
import { useViewStore } from '../../canvas/view-store';
import { useSelection } from '../../document';
import { creationArgs } from '../../nodes';
import { useToolStore } from '../../tools';
import { IconChoice } from './IconChoice';

/** Un tamaño predefinido, en vertical (el ancho es el lado corto, salvo en pantallas). */
interface Preset {
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

interface Group {
  readonly id: string;
  readonly label: MessageDescriptor;
  readonly icon: ReactNode;
  readonly presets: readonly Preset[];
}

/**
 * Tamaños de marco como los de Figma (en puntos CSS de cada dispositivo). Los nombres de los
 * equipos van tal cual; los genéricos, traducidos.
 */
export const FRAME_PRESETS: readonly Group[] = [
  {
    id: 'phone',
    label: msg`Celulares`,
    icon: <Smartphone aria-hidden="true" />,
    presets: [
      { name: 'iPhone 17 Pro', width: 402, height: 874 },
      { name: 'iPhone 17 Pro Max', width: 440, height: 956 },
      { name: 'iPhone 17', width: 402, height: 874 },
      { name: 'iPhone 16e', width: 390, height: 844 },
      { name: 'iPhone 15', width: 393, height: 852 },
      { name: 'iPhone SE', width: 375, height: 667 },
      { name: 'Pixel 10', width: 412, height: 923 },
      { name: 'Pixel 10 Pro XL', width: 412, height: 915 },
      { name: 'Galaxy S25', width: 360, height: 780 },
      { name: 'Android compacto', width: 412, height: 917 },
    ],
  },
  {
    id: 'tablet',
    label: msg`Tablets`,
    icon: <Tablet aria-hidden="true" />,
    presets: [
      { name: 'iPad Pro 13"', width: 1032, height: 1376 },
      { name: 'iPad Pro 11"', width: 834, height: 1210 },
      { name: 'iPad Air 11"', width: 820, height: 1180 },
      { name: 'iPad mini', width: 744, height: 1133 },
      { name: 'Galaxy Tab S10', width: 800, height: 1280 },
    ],
  },
  {
    id: 'desktop',
    label: msg`Computadoras`,
    icon: <Monitor aria-hidden="true" />,
    presets: [
      { name: 'MacBook Air 13"', width: 1280, height: 832 },
      { name: 'MacBook Air 15"', width: 1440, height: 932 },
      { name: 'MacBook Pro 14"', width: 1512, height: 982 },
      { name: 'MacBook Pro 16"', width: 1728, height: 1117 },
      { name: 'iMac 24"', width: 2240, height: 1260 },
      { name: 'Escritorio', width: 1440, height: 1024 },
      { name: 'Full HD', width: 1920, height: 1080 },
    ],
  },
  {
    id: 'presentation',
    label: msg`Presentaciones`,
    icon: <Presentation aria-hidden="true" />,
    presets: [
      { name: 'Diapositiva 16:9', width: 1920, height: 1080 },
      { name: 'Diapositiva 4:3', width: 1024, height: 768 },
    ],
  },
  {
    id: 'social',
    label: msg`Miniaturas y redes`,
    icon: <Sparkles aria-hidden="true" />,
    presets: [
      { name: 'Miniatura de YouTube', width: 1280, height: 720 },
      { name: 'Instagram (vertical)', width: 1080, height: 1350 },
      { name: 'Instagram (cuadrada)', width: 1080, height: 1080 },
      { name: 'Historia o reel', width: 1080, height: 1920 },
      { name: 'Publicación de X', width: 1600, height: 900 },
      { name: 'Publicación de LinkedIn', width: 1200, height: 627 },
      { name: 'Portada de Facebook', width: 1640, height: 624 },
    ],
  },
  {
    id: 'paper',
    label: msg`Papel`,
    icon: <StickyNote aria-hidden="true" />,
    presets: [
      { name: 'A4', width: 595, height: 842 },
      { name: 'A5', width: 420, height: 595 },
      { name: 'Carta', width: 612, height: 792 },
    ],
  },
  {
    id: 'watch',
    label: msg`Relojes`,
    icon: <Watch aria-hidden="true" />,
    presets: [
      { name: 'Apple Watch 46 mm', width: 208, height: 248 },
      { name: 'Apple Watch 42 mm', width: 187, height: 223 },
    ],
  },
];

const OPEN_BY_DEFAULT = new Set(['phone', 'desktop']);

/**
 * Panel de la herramienta Marco (como el de Figma): con un marco seleccionado, cambia su tamaño;
 * si no, crea uno nuevo en el centro de la vista. La orientación da vuelta los lados.
 */
export function FramePresets({ session }: { session: Session }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const selection = useSelection(session);
  const [open, setOpen] = useState<ReadonlySet<string>>(OPEN_BY_DEFAULT);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');

  const frames = selection.filter((id) => session.doc.typeOf(id) === 'frame');
  const resizing = frames.length > 0 && frames.length === selection.length;

  const apply = (preset: Preset) => {
    if (session.gestureActive || session.readOnly) return;
    const swap = orientation === 'landscape' && preset.height > preset.width;
    const width = swap ? preset.height : preset.width;
    const height = swap ? preset.width : preset.height;
    if (resizing) {
      session.execute(updateNodes, { ids: frames, props: { size: { width, height } } });
    } else {
      const { camera, viewport } = useViewStore.getState();
      const view = visibleRect(camera, viewport);
      const args = creationArgs(
        'frame',
        Math.round(view.x + view.width / 2 - width / 2),
        Math.round(view.y + view.height / 2 - height / 2),
        preset.name,
        '',
      );
      if (args.type === 'frame') {
        session.execute(createNode, { ...args, props: { ...args.props, size: { width, height } } });
      }
      // Si no entra en la vista, se ajusta el zoom para verlo entero.
      if (width > view.width || height > view.height) {
        useViewStore.getState().controller?.zoom('fit-selection');
      }
    }
    useToolStore.getState().setActive('move');
  };

  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
  };

  return (
    <section className="frame-presets" aria-label={t`Tamaños de marco`}>
      <header className="frame-presets__header">
        <h2 className="prop-section__title">
          {resizing ? t`Cambiar el tamaño del marco` : t`Tamaños de marco`}
        </h2>
        <IconChoice
          label={t`Orientación`}
          value={orientation}
          onChange={setOrientation}
          options={[
            {
              id: 'portrait',
              label: t`Vertical`,
              icon: <RectangleVertical aria-hidden="true" />,
            },
            {
              id: 'landscape',
              label: t`Horizontal`,
              icon: <RectangleHorizontal aria-hidden="true" />,
            },
          ]}
        />
      </header>
      {FRAME_PRESETS.map((group) => {
        const expanded = open.has(group.id);
        const panelId = `frame-presets-${group.id}`;
        return (
          <div key={group.id} className="frame-presets__group">
            <Button
              className="frame-presets__toggle"
              aria-expanded={expanded}
              aria-controls={panelId}
              onPress={() => toggle(group.id)}
            >
              <ChevronRight className="frame-presets__chevron" aria-hidden="true" />
              {group.icon}
              <span>{i18n._(group.label)}</span>
            </Button>
            {expanded ? (
              <ul id={panelId} className="frame-presets__list">
                {group.presets.map((preset) => {
                  const swap = orientation === 'landscape' && preset.height > preset.width;
                  const w = swap ? preset.height : preset.width;
                  const h = swap ? preset.width : preset.height;
                  return (
                    <li key={preset.name}>
                      <Button className="frame-presets__item" onPress={() => apply(preset)}>
                        <span className="frame-presets__name">{preset.name}</span>
                        <span className="frame-presets__size">
                          {w} × {h}
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
