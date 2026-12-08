import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

/**
 * Top-left logo "boom" splash that bursts open radially to reveal the dashboard
 * when the user enters the workspace.
 */
export function DashboardSplash() {
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const ring1Ref = useRef<HTMLSpanElement>(null);
  const ring2Ref = useRef<HTMLSpanElement>(null);
  const burstRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDone(true);
      return;
    }

    const root = rootRef.current;
    if (!root) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => setDone(true),
      });

      // 1) Logo pops in from top-left with a snappy boom
      tl.fromTo(
        logoRef.current,
        { scale: 0.25, opacity: 0, rotate: -18 },
        { scale: 1.25, opacity: 1, rotate: 0, duration: 0.34, ease: 'back.out(2.4)' }
      )
        .to(logoRef.current, { scale: 1, duration: 0.16, ease: 'power2.out' })
        // 2) Dual orange shockwave rings expand from top-left corner
        .fromTo(
          ring1Ref.current,
          { scale: 0.2, opacity: 0.95 },
          { scale: 16, opacity: 0, duration: 0.72, ease: 'power3.out' },
          0.14
        )
        .fromTo(
          ring2Ref.current,
          { scale: 0.15, opacity: 0.75 },
          { scale: 11, opacity: 0, duration: 0.64, ease: 'power2.out' },
          0.24
        )
        // 3) Warm orange radial flash expands and fades away to reveal dashboard
        .fromTo(
          burstRef.current,
          { scale: 0.2, opacity: 0.85 },
          { scale: 26, opacity: 0, duration: 0.68, ease: 'power3.inOut' },
          0.26
        )
        .to(
          root,
          { opacity: 0, duration: 0.36, ease: 'power2.out' },
          0.62
        );
    }, root);

    return () => ctx.revert();
  }, []);

  if (done) return null;

  return (
    <div ref={rootRef} className="dash-splash" aria-hidden="true">
      <div ref={burstRef} className="dash-splash-burst" />
      <span ref={ring1Ref} className="dash-splash-ring" />
      <span ref={ring2Ref} className="dash-splash-ring dash-splash-ring-2" />
      <div ref={logoRef} className="dash-splash-logo">
        <img src="/warmpulse-logo.svg" alt="" />
      </div>
    </div>
  );
}
