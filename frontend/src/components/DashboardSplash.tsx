import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

/**
 * Non-blocking dashboard entry splash:
 * 1. WarmPulse logo pops in at the center of the page.
 * 2. It glides smoothly to the top-left corner.
 * 3. The splash curtain fades out cleanly to reveal the already-mounted dashboard.
 */
export function DashboardSplash() {
  const [done, setDone] = useState(false);
  const backdropRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const logo = logoRef.current;
    const backdrop = backdropRef.current;
    if (!logo || !backdrop || typeof window === 'undefined') {
      setDone(true);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDone(true);
      return;
    }

    // Hard safety net: never keep the splash mounted past 1.4s
    const safety = window.setTimeout(() => setDone(true), 1400);

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          window.clearTimeout(safety);
          setDone(true);
        },
      });

      tl.fromTo(
        logo,
        {
          left: '50%',
          top: '50%',
          xPercent: -50,
          yPercent: -50,
          scale: 0.45,
          opacity: 0,
        },
        {
          scale: 1.12,
          opacity: 1,
          duration: 0.28,
          ease: 'back.out(2)',
        }
      )
        .to(logo, {
          scale: 1,
          duration: 0.12,
          ease: 'power2.out',
        })
        .to(logo, {
          left: '54px',
          top: '52px',
          scale: 0.72,
          duration: 0.38,
          ease: 'power3.inOut',
        })
        .to(
          backdrop,
          {
            opacity: 0,
            duration: 0.42,
            ease: 'power2.out',
          },
          '-=0.05'
        )
        .to(
          logo,
          {
            opacity: 0,
            scale: 0.65,
            duration: 0.25,
            ease: 'power2.out',
          },
          '<'
        );
    });

    return () => {
      window.clearTimeout(safety);
      ctx.revert();
    };
  }, []);

  if (done) return null;

  return (
    <>
      <div ref={backdropRef} className="dash-reveal-backdrop dash-reveal-overlay" aria-hidden="true" />
      <div ref={logoRef} className="dash-center-logo" aria-hidden="true">
        <img src="/warmpulse-logo.svg" alt="" />
      </div>
    </>
  );
}
