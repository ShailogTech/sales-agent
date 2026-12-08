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
        '.mk-grid-2, .mk-grid-3, .mk-grid-4, .mk-offers, .cards, .stat-grid, .bento-grid',
        root
      );
      grids.forEach((grid) => {
        const items = Array.from(grid.children).filter(
          (c): c is HTMLElement => c instanceof HTMLElement
        );
        if (!items.length) return;
        gsap.fromTo(
          items,
          { y: 20, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.5,
            stagger: 0.06,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: grid,
              start: 'top 92%',
              toggleActions: 'play none none none',
            },
          }
        );
      });

      const dashPanels = gsap.utils.toArray<HTMLElement>(
        '.panel, .status-hero, .magic-bento__card',
        root
      );
      if (dashPanels.length) {
        gsap.fromTo(
          dashPanels,
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.48,
            stagger: 0.05,
            ease: 'power2.out',
            clearProps: 'transform',
          }
        );
      }
    }, root);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
