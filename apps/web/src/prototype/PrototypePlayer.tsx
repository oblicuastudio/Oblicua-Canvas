import { useLingui } from '@lingui/react/macro';
import type { NodeId, Rect, Session } from '@oblicua-canvas/core';
import type { Interaction, Transition } from '@oblicua-canvas/format';
import { Button } from '@oblicua-canvas/ui';
import { RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useViewStore } from '../canvas/view-store';
import { topLevelFrames } from '../panels/properties/PrototypeSection';

/**
 * Vista previa del prototipo (H25, como Presentar de Figma): muestra un marco por vez, dibujado
 * con el mismo motor que el lienzo, con zonas activas sobre las capas que tienen interacciones.
 * Un clic (o pasar el puntero, o una espera) va a otro marco con su transición, vuelve o abre
 * un enlace. Esc cierra.
 */

interface PlayerState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const usePlayer = create<PlayerState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

interface Hotspot {
  id: NodeId;
  name: string;
  rect: Rect;
  interactions: Interaction[];
  /** Vínculo de un texto (formato 1.11). */
  link?: string;
}

/** Marco donde empieza: el de la página, el elegido (o el que lo contiene) o el primero. */
export function startFrame(session: Session): NodeId | undefined {
  const page = session.currentPage;
  const frames = topLevelFrames(session, page).map((frame) => frame.id);
  const start = (session.doc.require(page) as { prototypeStart?: string }).prototypeStart;
  if (start && frames.includes(start)) return start;
  for (const id of session.selection) {
    let current: NodeId | undefined = id;
    while (current !== undefined && !frames.includes(current))
      current = session.doc.parentOf(current);
    if (current !== undefined) return current;
  }
  return frames[0];
}

/** Solo se abren direcciones web, de mail o de teléfono. */
function openableLink(link: string): string | undefined {
  const value = link.trim();
  return /^(https?:|mailto:|tel:)/i.test(value) ? value : undefined;
}

/** Las capas del marco con interacciones (también el marco), en coordenadas del marco. */
function hotspotsOf(session: Session, frame: NodeId): Hotspot[] {
  const doc = session.doc;
  const origin = doc.worldBounds(frame);
  if (!origin) return [];
  const result: Hotspot[] = [];
  const visit = (id: NodeId) => {
    const node = doc.require(id) as {
      name: string;
      visible?: boolean;
      interactions?: Interaction[];
      type: string;
      style?: { link?: string };
      styleRuns?: { style: { link?: string } }[];
    };
    if (node.visible === false) return;
    const box = doc.worldBounds(id);
    // Un texto con vínculo (formato 1.11) lo abre con un clic, como en Figma.
    const link =
      node.type === 'text'
        ? node.style?.link || node.styleRuns?.find((run) => run.style.link)?.style.link
        : undefined;
    if (box && ((node.interactions && node.interactions.length > 0) || link)) {
      result.push({
        id,
        name: node.name,
        interactions: node.interactions ?? [],
        rect: { x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height },
        ...(link ? { link } : {}),
      });
    }
    for (const child of doc.childrenOf(id)) visit(child);
  };
  visit(frame);
  return result;
}

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Keyframes de entrada (y de salida, para empujar) de una transición. */
function keyframes(transition: Transition): { enter: Keyframe[]; leave?: Keyframe[] } {
  // El destino entra desde `direction`; al empujar, el marco anterior sale hacia el otro lado.
  const enterFrom = {
    left: 'translate(-100%, 0)',
    right: 'translate(100%, 0)',
    top: 'translate(0, -100%)',
    bottom: 'translate(0, 100%)',
  }[transition.direction];
  const leaveTo = {
    left: 'translate(100%, 0)',
    right: 'translate(-100%, 0)',
    top: 'translate(0, 100%)',
    bottom: 'translate(0, -100%)',
  }[transition.direction];
  const still = 'translate(0, 0)';
  switch (transition.type) {
    case 'dissolve':
      return { enter: [{ opacity: 0 }, { opacity: 1 }] };
    case 'slide-in':
      return { enter: [{ transform: enterFrom }, { transform: still }] };
    case 'push':
      return {
        enter: [{ transform: enterFrom }, { transform: still }],
        leave: [{ transform: still }, { transform: leaveTo }],
      };
    default:
      return { enter: [] };
  }
}

export function PrototypePlayer({ session }: { session: Session }) {
  const { t } = useLingui();
  const open = usePlayer((state) => state.open);
  const setOpen = usePlayer((state) => state.setOpen);
  const [history, setHistory] = useState<NodeId[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [previous, setPrevious] = useState<NodeId>();
  const enterRef = useRef<HTMLDivElement>(null);
  const leaveRef = useRef<HTMLDivElement>(null);
  const pending = useRef<Transition | undefined>(undefined);
  const current = history.at(-1);

  // Al abrir, empieza en el marco de inicio; al cerrar, se liberan las imágenes.
  useEffect(() => {
    if (!open) return;
    const start = startFrame(session);
    setHistory(start ? [start] : []);
    return () => {
      setImages((all) => {
        for (const url of Object.values(all)) URL.revokeObjectURL(url);
        return {};
      });
      setPrevious(undefined);
    };
  }, [open, session]);

  // Dibuja el marco actual (y lo guarda para volver).
  useEffect(() => {
    if (!current || images[current]) return;
    const controller = useViewStore.getState().controller;
    if (!controller) return;
    let cancelled = false;
    void controller.exportNodes([current], { format: 'png', scale: 2, suffix: '' }).then((file) => {
      if (cancelled || !file) return;
      const url = URL.createObjectURL(
        new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
      );
      setImages((all) => ({ ...all, [current]: url }));
    });
    return () => {
      cancelled = true;
    };
  }, [current, images]);

  // La transición corre cuando el marco nuevo ya está dibujado.
  useEffect(() => {
    const transition = pending.current;
    if (!current || !images[current] || !transition) return;
    pending.current = undefined;
    if (transition.type === 'instant' || reducedMotion()) {
      setPrevious(undefined);
      return;
    }
    const frames = keyframes(transition);
    const options = { duration: transition.duration, easing: transition.easing };
    enterRef.current?.animate(frames.enter, options);
    const leaving = frames.leave ? leaveRef.current?.animate(frames.leave, options) : undefined;
    const done = setTimeout(() => setPrevious(undefined), transition.duration);
    return () => {
      clearTimeout(done);
      leaving?.cancel();
    };
  }, [current, images]);

  const run = (interaction: Interaction) => {
    const action = interaction.action;
    if (action.type === 'open-url') {
      window.open(action.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (action.type === 'back') {
      if (history.length < 2) return;
      setPrevious(current);
      pending.current = { type: 'dissolve', direction: 'left', duration: 200, easing: 'ease-out' };
      setHistory((list) => list.slice(0, -1));
      return;
    }
    if (!session.doc.has(action.destination) || action.destination === current) return;
    setPrevious(current);
    pending.current = action.transition;
    setHistory((list) => [...list, action.destination]);
  };

  // Las esperas usan siempre la última versión de `run` (se reprograman solo al cambiar de marco).
  const runRef = useRef(run);
  runRef.current = run;

  // Las esperas del marco y de sus capas.
  const hotspots = current && session.doc.has(current) ? hotspotsOf(session, current) : [];
  useEffect(() => {
    if (!current) return;
    const timers = hotspotsOf(session, current).flatMap((spot) =>
      spot.interactions
        .filter((interaction) => interaction.trigger === 'after-delay')
        .map((interaction) => setTimeout(() => runRef.current(interaction), interaction.delay)),
    );
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [current, session]);

  // Esc cierra.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [open, setOpen]);

  if (!open) return null;
  const frame = current && session.doc.has(current) ? session.doc.require(current) : undefined;
  const layer = (
    id: NodeId | undefined,
    ref: React.RefObject<HTMLDivElement | null>,
    spots: Hotspot[],
  ) => {
    const box = id && session.doc.has(id) ? session.doc.worldBounds(id) : undefined;
    return id && images[id] && box ? (
      <div
        ref={ref}
        className="player__frame"
        style={{ width: box.width, height: box.height }}
        data-frame={session.doc.get(id)?.name}
      >
        <img src={images[id]} alt="" className="player__image" />
        {spots.map((spot) => {
          const click = spot.interactions.find((i) => i.trigger === 'click');
          const hover = spot.interactions.find((i) => i.trigger === 'hover');
          const link = !click && spot.link ? openableLink(spot.link) : undefined;
          if (link) {
            return (
              <a
                key={spot.id}
                className="player__hotspot"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  left: spot.rect.x,
                  top: spot.rect.y,
                  width: spot.rect.width,
                  height: spot.rect.height,
                }}
              >
                <span className="visually-hidden">{spot.name}</span>
              </a>
            );
          }
          if (!click && !hover) return null;
          return (
            <button
              key={spot.id}
              type="button"
              className="player__hotspot"
              aria-label={spot.name}
              style={{
                left: spot.rect.x,
                top: spot.rect.y,
                width: spot.rect.width,
                height: spot.rect.height,
              }}
              onClick={() => click && run(click)}
              onMouseEnter={() => hover && run(hover)}
            />
          );
        })}
      </div>
    ) : null;
  };

  return (
    <div
      className="player"
      role="dialog"
      aria-modal="true"
      aria-label={t`Vista previa del prototipo`}
    >
      <header className="player__bar">
        <span className="player__title">{frame?.name ?? t`Sin marcos para mostrar`}</span>
        <Button
          variant="ghost"
          aria-label={t`Reiniciar`}
          onPress={() => {
            const start = startFrame(session);
            setPrevious(undefined);
            setHistory(start ? [start] : []);
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          aria-label={t`Cerrar la vista previa`}
          onPress={() => setOpen(false)}
        >
          <X size={16} aria-hidden="true" />
        </Button>
      </header>
      <div className="player__stage" data-testid="vista-previa">
        {previous && previous !== current ? (
          <div className="player__slot">{layer(previous, leaveRef, [])}</div>
        ) : null}
        <div className="player__slot">{layer(current, enterRef, hotspots)}</div>
      </div>
    </div>
  );
}
