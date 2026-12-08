import { useEffect, useState, type RefObject } from 'react';
import gsap from 'gsap';

/**
 * Circular portal reveal from the top-left logo — matches the video's
 * 00:01 -> 00:02 radial clip-path expansion across the dashboard.
 */
export function DashboardSplash({ shellRef }: { shellRef: RefObject<HTMLDivElement | null> }) {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDone(true);
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          gsap.set(shell, { clearProps: 'clipPath' });
          setDone(true);
        },
      });

      // Start clipped to a small circle around the top-left WarmPulse logo,
      // pause briefly as the logo settles, then expand radially to reveal the dashboard.
      tl.fromTo(
        shell,
        { clipPath: 'circle(34px at 54px 52px)' },
        { clipPath: 'circle(42px at 54px 52px)', duration: 0.22, ease: 'power2.out' }
      ).to(shell, {
        clipPath: 'circle(155% at 54px 52px)',
        duration: 0.85,
        ease: 'power3.inOut',
      });
    });

    return () => ctx.revert();
  }, [shellRef]);

  if (done) return null;

  return <div className="dash-reveal-backdrop" aria-hidden="true" />;
}
