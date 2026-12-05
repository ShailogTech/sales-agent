import { useEffect, useState } from 'react';
import type { ModuleKey, PageKey } from './types';

/**
 * Path router — /page or /page/sub (e.g. /leads/board, /settings/email).
 * Uses the History API (pushState + popstate) so URLs have no hash fragment.
 * Also maps each PageKey to one of the 3 top-level workspace modules:
 *   Leads Automation · Sales Automation · Process Automation.
 */

const PAGES: PageKey[] = [
  'home',
  'todo',
  'leads',
  'approvals',
  'activity',
  'warmup',
  'mail',
  'followups',
  'tasks',
  'whatsapp',
  'calls',
  'integrations',
  'conversations',
  'replies',
  'triggers',
  'notifications',
  'assistant',
  'settings',
];

const SALES_PAGES = new Set<PageKey>(['followups', 'tasks', 'whatsapp', 'calls', 'integrations']);
const PROCESS_PAGES = new Set<PageKey>(['conversations', 'replies', 'triggers', 'notifications']);

let lastActiveModule: ModuleKey = 'leads';

export function moduleForPage(page: PageKey): ModuleKey {
  if (SALES_PAGES.has(page)) {
    lastActiveModule = 'sales';
    return 'sales';
  }
  if (PROCESS_PAGES.has(page)) {
    lastActiveModule = 'process';
    return 'process';
  }
  if (page === 'assistant' || page === 'settings') {
    return lastActiveModule;
  }
  lastActiveModule = 'leads';
  return 'leads';
}

export function defaultPageForModule(mod: ModuleKey): PageKey {
  if (mod === 'sales') return 'followups';
  if (mod === 'process') return 'conversations';
  return 'home';
}

export interface Route {
  page: PageKey;
  sub: string;
}

export function parseRoute(pathname = window.location.pathname): Route {
  const [page = '', sub = ''] = pathname.replace(/^\//, '').split('/');
  // Map /todo/<sub-tab> cleanly to the dedicated page in the new 3-module structure
  if (page === 'todo') {
    if (sub === 'replies') return { page: 'replies', sub: '' };
    if (sub === 'tasks') return { page: 'tasks', sub: '' };
    return { page: 'approvals', sub: '' };
  }
  return PAGES.includes(page as PageKey) ? { page: page as PageKey, sub } : { page: 'home', sub: '' };
}

/** A page with unsaved work can veto in-app navigation (returns true = allow). */
const guards = new Set<() => boolean>();

/** Register a guard; returns the function that unregisters exactly this one. */
export function addNavigationGuard(fn: () => boolean): () => void {
  guards.add(fn);
  return () => {
    guards.delete(fn);
  };
}

export function navigate(page: PageKey, sub = ''): void {
  for (const g of guards) if (!g()) return;
  if (page === 'todo') {
    if (sub === 'replies') {
      navigate('replies');
      return;
    }
    if (sub === 'tasks') {
      navigate('tasks');
      return;
    }
    navigate('approvals');
    return;
  }
  const next = `/${page}${sub ? `/${sub}` : ''}`;
  if (window.location.pathname !== next) {
    window.history.pushState(null, '', next);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function navigateModule(mod: ModuleKey): void {
  lastActiveModule = mod;
  navigate(defaultPageForModule(mod));
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute());
  useEffect(() => {
    const onChange = () => setRoute(parseRoute());
    window.addEventListener('popstate', onChange);
    return () => window.removeEventListener('popstate', onChange);
  }, []);
  return route;
}

// ── admin console routing — slug-prefixed paths ───────────────────────────

export function parseAdminRoute(pathname = window.location.pathname): { slug: string; page: string } | null {
  const m = pathname.match(/^\/(\d{6})(?:\/([a-z-]+))?\/?$/);
  if (!m) return null;
  return { slug: m[1], page: m[2] || 'overview' };
}

export function navigateAdmin(slug: string, page: string): void {
  const next = `/${slug}/${page}`;
  if (window.location.pathname !== next) {
    window.history.pushState(null, '', next);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function isLegacyPlatformPath(pathname = window.location.pathname): boolean {
  return pathname.startsWith('/platform/');
}
