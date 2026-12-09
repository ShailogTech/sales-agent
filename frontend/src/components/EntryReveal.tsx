import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

const DONE_KEY = 'wp-entry-reveal-done';
/** Hard cap: the dashboard must never wait on this animation. */
const SAFETY_MS = 2600;

/**
 * Dashboard entry reveal — the WarmPulse logo fades in at the center of the
 * screen, glides to its spot in the sidebar's top-left corner, and the
 * dashboard shows through as the curtain lifts.
 *
 * Strictly non-blocking: the dashboard renders underneath from the first
 * frame (data loading starts in parallel), the overlay never swallows clicks,
 * a safety timer removes it no matter what, and it plays once per browser
 * session. Skipped entirely for reduced-motion users or on any error.
 */
export function EntryReveal() {
  const [show, setShow] = useState(() => {
    try {
      return sessionStorage.getItem(DONE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!show) return;
    // mark at once — a crash below must never leave the curtain for next time
    try {
      sessionStorage.setItem(DONE_KEY, '1');
    } catch {
      /* storage unavailable — still fine, the safety timer closes it */
    }
    const safety = window.setTimeout(() => setShow(false), SAFETY_MS);
    const logo = logoRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!logo || reduced) {
      setShow(false);
      return () => window.clearTimeout(safety);
    }
    try {
      const rect = document.querySelector('.navbar-logo img')?.getBoundingClientRect();
      const tl = gsap.timeline({ onComplete: () => setShow(false) });
      tl.fromTo(logo, { scale: 0.72, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'power2.out' });
      if (rect) {
        // glide from the center to where the brand logo sits in the sidebar
        const dx = rect.left + rect.width / 2 - window.innerWidth / 2;
        const dy = rect.top + rect.height / 2 - window.innerHeight / 2;
        tl.to(logo, { x: dx, y: dy, scale: rect.width / logo.offsetWidth, duration: 0.75, ease: 'power3.inOut', delay: 0.15 });
      }
      tl.to(rootRef.current, { opacity: 0, duration: 0.45, ease: 'power2.inOut' }, '-=0.15');
      return () => {
        window.clearTimeout(safety);
        tl.kill();
      };
    } catch {
      setShow(false);
      return () => window.clearTimeout(safety);
    }
  }, [show]);

  if (!show) return null;
  return (
    <div className="entry-reveal" ref={rootRef} aria-hidden>
      <img ref={logoRef} src="/warmpulse-logo.svg" alt="" className="entry-reveal-logo" />
    </div>
  );
}
