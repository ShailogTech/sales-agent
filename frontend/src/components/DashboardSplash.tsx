import { useEffect, useRef, useState, type RefObject } from 'react';
import gsap from 'gsap';

/**
 * Dashboard entry sequence:
 * 1. WarmPulse logo loads cleanly in the center of the page.
 * 2. It glides smoothly to the top-left corner.
 * 3. A circular portal expands from that top-left spot to reveal the dashboard.
 */
export function DashboardSplash({ shellRef }: { shellRef: RefObject<HTMLDivElement | null> }) {
  const [done, setDone] = useState(false);
  const backdropRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const shell = shellRef.current;
    const logo = logoRef.current;
    const backdrop = backdropRef.current;
    if (!shell || !logo || !backdrop || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDone(true);
      return;
    }

    const finish = () => {
      gsap.set(shell, { clearProps: 'clipPath' });
      setDone(true);
    };

    // Hard safety net: never leave the dashboard hidden or clipped past 1.8s
    const safety = window.setTimeout(finish, 1800);

    const ctx = gsap.context(() => {
      gsap.set(shell, { clipPath: 'circle(0px at 54px 52px)' });

      const tl = gsap.timeline({
        onComplete: () => {
          window.clearTimeout(safety);
          finish();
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
          duration: 0.32,
          ease: 'back.out(2)',
        }
      )
        .to(logo, {
          scale: 1,
          duration: 0.14,
          ease: 'power2.out',
        })
        .to(logo, {
          left: '54px',
          top: '52px',
          scale: 0.72,
          duration: 0.42,
          ease: 'power3.inOut',
        })
        .to(
          shell,
          {
            clipPath: 'circle(155% at 54px 52px)',
            duration: 0.72,
            ease: 'power3.inOut',
          },
          '-=0.06'
        )
        .to(
          logo,
          {
            opacity: 0,
            scale: 0.6,
            duration: 0.22,
            ease: 'power2.out',
          },
          '<'
        );
    });

    return () => {
      window.clearTimeout(safety);
      gsap.set(shell, { clearProps: 'clipPath' });
      ctx.revert();
    };
  }, [shellRef]);

  if (done) return null;

  return (
    <>
      <div ref={backdropRef} className="dash-reveal-backdrop" aria-hidden="true" />
      <div ref={logoRef} className="dash-center-logo" aria-hidden="true">
        <img src="/warmpulse-logo.svg" alt="" />
      </div>
    </>
  );
}
