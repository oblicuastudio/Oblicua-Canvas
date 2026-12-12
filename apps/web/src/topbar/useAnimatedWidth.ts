import { type RefObject, useEffect } from 'react';

/**
 * Cuando cambia el ancho natural del elemento (otras herramientas en otro modo), lo anima del
 * ancho anterior al nuevo, en vez de saltar. Sin animación si se pidió menos movimiento.
 */
export function useAnimatedWidth(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    let last = element.getBoundingClientRect().width;
    let animating = false;
    const observer = new ResizeObserver(() => {
      if (animating) return;
      const next = element.getBoundingClientRect().width;
      const previous = last;
      last = next;
      if (Math.abs(next - previous) < 1) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      animating = true;
      element.style.overflow = 'hidden';
      const animation = element.animate([{ width: `${previous}px` }, { width: `${next}px` }], {
        duration: 260,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      });
      const done = () => {
        element.style.overflow = '';
        animating = false;
        last = element.getBoundingClientRect().width;
      };
      animation.addEventListener('finish', done);
      animation.addEventListener('cancel', done);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
}
