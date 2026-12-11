import { useLingui } from '@lingui/react/macro';
import { type CSSProperties, useEffect, useRef } from 'react';

/**
 * Cursores de colores que recorren el banner del Inicio, como los de la colaboración en el
 * editor: dicen, sin palabras, que Canvas es para diseñar con otros. Son ilustrativos (llevan
 * roles, no nombres de personas), no se enfocan ni reciben clics, y con movimiento reducido
 * quedan quietos en su lugar.
 */

interface Walker {
  label: string;
  color: string;
  /** Puntos que recorre, en fracciones del banner: por los bordes, sin tapar el titular ni la caja. */
  path: [number, number][];
}

/** Tiempo de cada tramo y de la pausa en cada punto, en milisegundos. */
const LEG_MS = 2600;
const PAUSE_MS = 900;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function LiveCursors({ className }: { className?: string }) {
  const { t } = useLingui();
  const hostRef = useRef<HTMLDivElement>(null);

  const walkers: Walker[] = [
    {
      label: t`Diseño`,
      color: '#ff1a8c',
      path: [
        [0.02, 0.16],
        [0.08, 0.06],
        [0.05, 0.3],
        [0.01, 0.22],
      ],
    },
    {
      label: t`Producto`,
      color: '#ff8a00',
      path: [
        [0.84, 0.06],
        [0.88, 0.22],
        [0.78, 0.03],
        [0.86, 0.14],
      ],
    },
    {
      label: t`Dev`,
      color: '#10d0ff',
      path: [
        [0.04, 0.8],
        [0.14, 0.9],
        [0.09, 0.72],
        [0.02, 0.88],
      ],
    },
    {
      label: t`Marketing`,
      color: '#3cdc6b',
      path: [
        [0.8, 0.82],
        [0.72, 0.9],
        [0.84, 0.74],
        [0.76, 0.87],
      ],
    },
    {
      label: t`Contenido`,
      color: '#ffd400',
      path: [
        [0.28, 0.03],
        [0.4, 0.07],
        [0.32, 0.1],
        [0.44, 0.02],
      ],
    },
    {
      label: t`Ilustración`,
      color: '#b23df5',
      path: [
        [0.5, 0.8],
        [0.42, 0.76],
        [0.57, 0.79],
        [0.46, 0.83],
      ],
    },
  ];

  // Los recorridos son fijos: el efecto corre una vez.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `walkers` cambia solo de idioma, no de forma.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cursors = [...host.querySelectorAll<HTMLElement>('[data-cursor]')];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let width = host.clientWidth;
    let height = host.clientHeight;
    const observer = new ResizeObserver(() => {
      width = host.clientWidth;
      height = host.clientHeight;
      if (reduced) draw(0);
    });
    observer.observe(host);

    const draw = (time: number) => {
      cursors.forEach((cursor, i) => {
        const path = walkers[i]?.path ?? [];
        if (path.length === 0) return;
        // Cada cursor arranca desfasado, así no se mueven todos a la vez.
        const local = time + i * 1370;
        const cycle = LEG_MS + PAUSE_MS;
        const leg = Math.floor(local / cycle) % path.length;
        const progress = Math.min(1, (local % cycle) / LEG_MS);
        const from = path[leg] as [number, number];
        const to = path[(leg + 1) % path.length] as [number, number];
        const k = reduced ? 0 : ease(progress);
        const x = (from[0] + (to[0] - from[0]) * k) * width;
        const y = (from[1] + (to[1] - from[1]) * k) * height;
        cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      });
    };

    const loop = (time: number) => {
      draw(time);
      frame = requestAnimationFrame(loop);
    };
    if (reduced) draw(0);
    else frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={hostRef} className={className} aria-hidden="true">
      {walkers.map((walker) => (
        <span
          key={walker.color}
          className="live-cursor"
          data-cursor=""
          style={{ '--cursor-color': walker.color } as CSSProperties}
        >
          <svg width="18" height="20" viewBox="0 0 18 20" aria-hidden="true">
            <path
              d="M1.5 1.5 L16 9.2 L9.4 10.6 L6.4 17.6 Z"
              fill="var(--cursor-color)"
              stroke="#fff"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span className="live-cursor__label">{walker.label}</span>
        </span>
      ))}
    </div>
  );
}
