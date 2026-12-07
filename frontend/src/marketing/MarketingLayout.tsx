import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FloatingPillNavigation, type FloatingPillNavItem } from '../components/FloatingPillNavigation';
import { useGsapScrollReveal } from '../lib/useGsapScrollReveal';
import { COMPANY, ROUTES } from './site';
import '../marketing.css';

const NAV_ITEMS: FloatingPillNavItem[] = [
  {
    label: 'AI',
    href: '/#ai-agents',
    dropdown: [
      { label: 'Agents', href: '/#ai-agents' },
    ],
  },
  {
    label: 'Features',
    href: '/#features',
    dropdown: [
      { label: 'Find Customers', href: '/#lead-automation' },
      { label: 'Reach Out', href: '/#sales-automation' },
      { label: 'Replies & Rules', href: '/#process-automation' },
    ],
  },
  { label: 'How it works', href: '/how-it-works' },
  { label: 'Pricing', href: '/pricing' },
  {
    label: 'Customers',
    href: '/#customers',
    dropdown: [
      { label: 'Use cases', href: '/#use-cases' },
      { label: 'Testimonials', href: '/#testimonials' },
    ],
  },
  { label: 'Contact', href: '/#contact' },
];

function resolveActiveNavLabel(): string {
  if (typeof window === 'undefined') return 'AI';
  const { pathname, hash } = window.location;
  if (pathname === '/' && hash === '#contact') return 'Contact';
  if (pathname === '/' && (hash === '#customers' || hash === '#use-cases' || hash === '#testimonials')) return 'Customers';
  if (pathname === '/' && (hash === '#features' || hash === '#lead-automation' || hash === '#sales-automation' || hash === '#process-automation')) return 'Features';
  if (pathname.startsWith('/how-it-works')) return 'How it works';
  if (pathname.startsWith('/pricing')) return 'Pricing';
  return 'AI';
}

/** Prerendered /compare/* pages — surfaced as footer-adjacent links for SEO. */
const COMPARE_ROUTES = ROUTES.filter((r) => r.path.startsWith('/compare/'));

/** '/compare/apollo-alternative' → 'Apollo' for a compact link label. */
function compareLabel(path: string): string {
  const slug = path.replace('/compare/', '').replace(/-alternative$/, '');
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Shared chrome for every public page: navbar + footer with REAL <a href>
 * links (crawlable, work without JS). "Sign in" either hands control back to
 * App.tsx (on /, via onEnterDashboard) or links to /?signin=1, which App
 * reads to open the sign-in screen directly.
 */
export function MarketingLayout({
  children,
  onEnterDashboard,
}: {
  children: ReactNode;
  onEnterDashboard?: () => void;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<string>(resolveActiveNavLabel);
  const mainRef = useRef<HTMLElement>(null);

  useGsapScrollReveal(mainRef);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // mobile menu: Escape closes, and a route change (link click) closes it
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  useEffect(() => {
    const syncNav = () => setActiveNav(resolveActiveNavLabel());
    window.addEventListener('hashchange', syncNav);
    window.addEventListener('popstate', syncNav);
    return () => {
      window.removeEventListener('hashchange', syncNav);
      window.removeEventListener('popstate', syncNav);
    };
  }, []);

  // Live scroll-spy on the home page: highlight AI / Features / Customers / Contact as the user scrolls
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== '/') return undefined;

    const SECTIONS: Array<{ id: string; label: string }> = [
      { id: 'contact', label: 'Contact' },
      { id: 'customers', label: 'Customers' },
      { id: 'features', label: 'Features' },
      { id: 'ai-agents', label: 'AI' },
    ];

    let rafId = 0;
    const updateFromScroll = () => {
      rafId = 0;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
      if (atBottom && document.getElementById('contact')) {
        setActiveNav('Contact');
        return;
      }

      const triggerY = 160;
      for (const sec of SECTIONS) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= triggerY && rect.bottom > 80) {
          setActiveNav(sec.label);
          return;
        }
      }

      if (window.scrollY < 240) {
        setActiveNav('AI');
      }
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateFromScroll);
    };

    updateFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const signIn = onEnterDashboard ? (
    <button type="button" className="lp-cta lp-cta-solid" onClick={onEnterDashboard}>
      Sign in →
    </button>
  ) : (
    <a className="lp-cta lp-cta-solid" href="/?signin=1">
      Sign in →
    </a>
  );

  return (
    <div className="lp">
      <header className={`lp-nav ${scrolled || menuOpen ? 'lp-nav-scrolled' : ''}`}>
        <div className="lp-nav-inner">
          <a className="lp-brand" href="/">
            <img src="/warmpulse-logo.svg" alt="WarmPulse home" />
          </a>
          <FloatingPillNavigation
            items={NAV_ITEMS}
            activeLink={activeNav}
            backgroundColor="transparent"
            textColor="#111111"
            activeBackgroundColor="#fff7ed"
            activeTextColor="#c2410c"
            className="lp-floating-pill-nav"
          />
          <div className="lp-nav-ctas">
            {signIn}
            {/* ≤760px the link row is hidden — this opens the mobile menu */}
            <button
              type="button"
              className="lp-nav-burger"
              aria-expanded={menuOpen}
              aria-controls="lp-mobile-links"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                {menuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                )}
              </svg>
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav id="lp-mobile-links" className="lp-mobile-links" aria-label="Mobile">
            <a href="/#ai-agents" onClick={() => setMenuOpen(false)}>AI · Agents</a>
            <a href="/#lead-automation" onClick={() => setMenuOpen(false)}>Features · Find Customers</a>
            <a href="/#sales-automation" onClick={() => setMenuOpen(false)}>Features · Reach Out</a>
            <a href="/#process-automation" onClick={() => setMenuOpen(false)}>Features · Replies &amp; Rules</a>
            <a href="/how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="/pricing" onClick={() => setMenuOpen(false)}>Pricing</a>
            <a href="/#use-cases" onClick={() => setMenuOpen(false)}>Customers · Use cases</a>
            <a href="/#testimonials" onClick={() => setMenuOpen(false)}>Customers · Testimonials</a>
            <a href="/#contact" onClick={() => setMenuOpen(false)}>Contact</a>
          </nav>
        )}
      </header>

      <main id="main" ref={mainRef}>{children}</main>

      {/* Compare links sit ABOVE the footer element, not inside it: the e2e
          suite asserts footer.lp-footer stays slim (≤6 links), so this is a
          separate nav with its own link budget. */}
      {COMPARE_ROUTES.length > 0 && (
        <nav className="lp-compare-row" aria-label="Compare WarmPulse">
          <span>Compare</span>
          {COMPARE_ROUTES.map((r) => (
            <a key={r.path} href={r.path}>
              WarmPulse vs {compareLabel(r.path)}
            </a>
          ))}
        </nav>
      )}

      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-brand">
            <div className="lp-footer-logo-wrap">
              <img src="/warmpulse-logo.svg" alt="WarmPulse logo" />
            </div>
            <strong>{COMPANY.product} · by {COMPANY.name}</strong>
            <p>Find the Lead. Know the Need. Win the Deal.</p>
            <p className="lp-footer-summary">
              Inbox warmup, AI lead discovery, website audits, and personalized cold email outreach — all in one CRM.
            </p>
          </div>

          <div className="lp-footer-col">
            <strong className="lp-footer-heading">Platform</strong>
            <ul className="lp-footer-details">
              <li>AI Agents · Search, Profile, Copywrite &amp; Responder</li>
              <li>Find Customers, Reach Out &amp; Replies &amp; Rules</li>
              <li>Inbox Warmup &amp; Daily 8 PM IST Reports</li>
              <li><a href="/pricing">View Plans &amp; Pricing →</a></li>
            </ul>
          </div>

          <div className="lp-footer-contact">
            <strong className="lp-footer-heading">Contact &amp; Office</strong>
            <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
            <a href={COMPANY.phoneHref}>{COMPANY.phone}</a>
            <a href={COMPANY.website} target="_blank" rel="noreferrer">
              shailog.com
            </a>
            <span className="lp-footer-meta">{COMPANY.city}, {COMPANY.region}, India</span>
            <span className="lp-footer-meta">Mon–Sat · 9:30 AM – 6:30 PM IST</span>
          </div>
        </div>

        <div className="lp-footer-bar">
          <span>© {new Date().getFullYear()} {COMPANY.name}. All rights reserved.</span>
          <nav className="lp-footer-legal" aria-label="Legal">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
