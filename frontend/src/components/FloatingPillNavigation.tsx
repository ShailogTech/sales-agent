import { motion } from 'motion/react';
import { startTransition, useEffect, useRef, useState } from 'react';

export interface FloatingPillDropdownItem {
  label: string;
  href: string;
  description?: string;
}

export interface FloatingPillNavItem {
  label: string;
  href: string;
  target?: '_self' | '_blank';
  dropdown?: FloatingPillDropdownItem[];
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
  activeLink = 'AI',
  backgroundColor = 'transparent',
  textColor = '#111111',
  activeBackgroundColor = 'transparent',
  activeTextColor = '#ea580c',
  padding = 0,
  gap = 8,
  linkPadding = '8px 12px',
  className = '',
}: FloatingPillNavigationProps) {
  const [internalActiveLink, setInternalActiveLink] = useState(activeLink);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const [navBorderRadius, setNavBorderRadius] = useState(50);
  const [linkBorderRadius, setLinkBorderRadius] = useState(25);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = (label: string) => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenDropdown((cur) => (cur === label ? null : cur));
      closeTimerRef.current = null;
    }, 150);
  };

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

  useEffect(() => {
    if (!openDropdown) return undefined;
    const onDocPointer = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenDropdown(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenDropdown(null);
    };
    document.addEventListener('mousedown', onDocPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [openDropdown]);

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        backgroundColor,
        borderRadius: 0,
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
        const hasDropdown = !!(item.dropdown && item.dropdown.length > 0);
        const isOpen = openDropdown === item.label;
        return (
          <div
            key={item.label}
            className="lp-nav-item-wrap"
            onMouseEnter={() => {
              if (!hasDropdown) return;
              cancelClose();
              setOpenDropdown(item.label);
            }}
            onMouseLeave={() => {
              if (hasDropdown) scheduleClose(item.label);
            }}
          >
            <a
              ref={index === 0 ? linkRef : null}
              href={item.href}
              target={item.target}
              rel={item.target === '_blank' ? 'noreferrer' : undefined}
              aria-expanded={hasDropdown ? isOpen : undefined}
              aria-haspopup={hasDropdown ? 'menu' : undefined}
              onClick={(e) => {
                if (hasDropdown) {
                  if (!isOpen) {
                    e.preventDefault();
                    setOpenDropdown(item.label);
                  } else {
                    setOpenDropdown(null);
                  }
                } else {
                  setOpenDropdown(null);
                }
                startTransition(() => {
                  setInternalActiveLink(item.label);
                });
              }}
              style={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: linkPadding,
                textDecoration: 'none',
                color: isActive ? activeTextColor : textColor,
                cursor: 'pointer',
                zIndex: 1,
                transition: 'color 0.3s ease',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                fontFamily: "var(--font, 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)",
                fontSize: '16.5px',
                fontWeight: 500,
                letterSpacing: '-0.005em',
                lineHeight: '24px',
                whiteSpace: 'nowrap',
              }}
            >
              {isActive && (
                <motion.div
                  layoutId="floatingPillActiveBg"
                  style={{
                    position: 'absolute',
                    left: 12,
                    right: 12,
                    bottom: 2,
                    height: 2,
                    backgroundColor: activeTextColor,
                    borderRadius: 0,
                    zIndex: 1,
                  }}
                  transition={{
                    type: 'spring',
                    stiffness: 800,
                    damping: 60,
                    mass: 1,
                  }}
                />
              )}
              <span>{item.label}</span>
              {hasDropdown && (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{
                    transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.18s ease',
                  }}
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              )}
            </a>
            {hasDropdown && isOpen && (
              <div className="lp-nav-dropdown" role="menu" aria-label={`${item.label} submenu`}>
                {item.dropdown!.map((sub) => (
                  <a
                    key={sub.label}
                    href={sub.href}
                    role="menuitem"
                    className="lp-nav-dropdown-item"
                    onClick={() => {
                      setOpenDropdown(null);
                      startTransition(() => setInternalActiveLink(item.label));
                    }}
                  >
                    <strong>{sub.label}</strong>
                    {sub.description && <small>{sub.description}</small>}
                  </a>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
