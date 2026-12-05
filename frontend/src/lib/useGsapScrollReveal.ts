import { useEffect, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/**
 * Smoothly reveals sections and card grids as the user scrolls using GSAP + ScrollTrigger.
 * Skips elements that already manage their own scroll choreography (e.g. .hiw-step-row).
 */
export function useGsapScrollReveal(containerRef: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      const targets = gsap.utils.toArray<HTMLElement>(
        '.lp-section:not(.lp-hero):not(.hiw-hero):not(.hiw-steps-band), .hiw-story-head, .mk-audit, .mk-table, .mk-soon',
        root
      );
      targets.forEach((el) => {
        gsap.fromTo(
          el,
          { y: 32, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.7,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 88%',
              toggleActions: 'play none none reverse',
            },
          }
        );
      });

      const grids = gsap.utils.toArray<HTMLElement>(
        '.mk-grid-2, .mk-grid-3, .mk-grid-4, .mk-offers, .cards',
        root
      );
      grids.forEach((grid) => {
        const items = Array.from(grid.children).filter(
          (c): c is HTMLElement => c instanceof HTMLElement
        );
        if (!items.length) return;
        gsap.fromTo(
          items,
          { y: 28, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.62,
            stagger: 0.1,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: grid,
              start: 'top 88%',
              toggleActions: 'play none none reverse',
            },
          }
        );
      });
    }, root);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
