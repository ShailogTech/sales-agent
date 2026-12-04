import { motion } from 'motion/react';
import { startTransition, useEffect, useRef, useState } from 'react';

export interface FloatingPillNavItem {
  label: string;
  href: string;
  target?: '_self' | '_blank';
}

interface FloatingPillNavigationProps {
  items: FloatingPillNavItem[];
  activeLink?: string;
  backgroundColor?: string;
  textColor?: string;
  activeBackgroundColor?: string;
  activeTextColor?: string;
  padding?: number;
  gap?: number;
  linkPadding?: string;
  className?: string;
}

/**
 * Pill-shaped navigation with an animated spring background that shifts
 * between links on click (ported from Framer's FloatingPillNavigation).
 */
export function FloatingPillNavigation({
  items,
  activeLink = 'Home',
  backgroundColor = '#ECE8E1',
  textColor = '#1C1917',
  activeBackgroundColor = '#1D1D1F',
  activeTextColor = '#FFFFFF',
  padding = 5,
  gap = 2,
  linkPadding = '9px 18px',
  className = '',
}: FloatingPillNavigationProps) {
  const [internalActiveLink, setInternalActiveLink] = useState(activeLink);
  const navRef = useRef<HTMLElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const [navBorderRadius, setNavBorderRadius] = useState(50);
  const [linkBorderRadius, setLinkBorderRadius] = useState(25);

  useEffect(() => {
    startTransition(() => {
      setInternalActiveLink(activeLink);
    });
  }, [activeLink]);

  useEffect(() => {
    const updateBorderRadii = () => {
      if (navRef.current) {
        setNavBorderRadius(navRef.current.offsetHeight / 2);
      }
      if (linkRef.current) {
        setLinkBorderRadius(linkRef.current.offsetHeight / 2);
      }
    };

    updateBorderRadii();
    if (typeof ResizeObserver === 'undefined') return;
    const resizeObserver = new ResizeObserver(updateBorderRadii);
    if (navRef.current) resizeObserver.observe(navRef.current);
    if (linkRef.current) resizeObserver.observe(linkRef.current);
    return () => resizeObserver.disconnect();
  }, [linkPadding, items]);

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        backgroundColor,
        borderRadius: navBorderRadius,
        padding,
        gap,
        position: 'relative',
        width: 'max-content',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {items.map((item, index) => {
        const isActive = item.label === internalActiveLink;
        return (
          <a
            key={item.label}
            ref={index === 0 ? linkRef : null}
            href={item.href}
            target={item.target}
            rel={item.target === '_blank' ? 'noreferrer' : undefined}
            onClick={() => {
              startTransition(() => {
                setInternalActiveLink(item.label);
              });
            }}
            style={{
              position: 'relative',
              padding: linkPadding,
              textDecoration: 'none',
              color: isActive ? activeTextColor : textColor,
              cursor: 'pointer',
              zIndex: 1,
              transition: 'color 0.3s ease',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              fontSize: '14.5px',
              fontWeight: 500,
              letterSpacing: '-0.01em',
              lineHeight: '20px',
              whiteSpace: 'nowrap',
            }}
          >
            {isActive && (
              <motion.div
                layoutId="floatingPillActiveBg"
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: activeBackgroundColor,
                  borderRadius: linkBorderRadius,
                  zIndex: -1,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 800,
                  damping: 60,
                  mass: 1,
                }}
              />
            )}
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}
