import { useEffect, useRef, useState } from 'react';
import {
  IconBell,
  IconBolt,
  IconBranch,
  IconBuilding,
  IconChat,
  IconCheck,
  IconFlame,
  IconHome,
  IconInbox,
  IconLogout,
  IconMail,
  IconPlug,
  IconPulse,
  IconSend,
  IconSettings,
} from './icons';
import type { IconProps } from './icons';
import { getCurrentUser } from '../lib/api';
import type { CurrentUser } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { navigate } from '../lib/router';
import { useWorkspaceStatus } from '../lib/status';
import type { ModuleKey, PageKey } from '../lib/types';

interface NavEntry {
  key: PageKey;
  label: string;
  icon: (p: IconProps) => JSX.Element;
}

const MODULE_LABELS: Record<ModuleKey, string> = {
  leads: 'Find Customers',
  sales: 'Reach Out',
  process: 'Replies & Rules',
};

const MODULE_ORDER: ModuleKey[] = ['leads', 'sales', 'process'];

const MODULE_NAV: Record<ModuleKey, NavEntry[]> = {
  leads: [
    { key: 'home', label: 'Home', icon: IconHome },
    { key: 'leads', label: 'Leads & Deals', icon: IconBuilding },
    { key: 'approvals', label: 'Approvals', icon: IconInbox },
    { key: 'warmup', label: 'Warmup', icon: IconFlame },
    { key: 'mail', label: 'Mail', icon: IconMail },
    { key: 'activity', label: 'Activity', icon: IconPulse },
  ],
  sales: [
    { key: 'followups', label: 'Follow-ups', icon: IconBranch },
    { key: 'tasks', label: 'Tasks', icon: IconCheck },
    { key: 'whatsapp', label: 'WhatsApp', icon: IconSend },
    { key: 'chats', label: 'Chats', icon: IconChat },
    { key: 'integrations', label: 'LinkedIn & Apps', icon: IconPlug },
  ],
  process: [
    { key: 'conversations', label: 'Conversations', icon: IconChat },
    { key: 'replies', label: 'Replies', icon: IconInbox },
    { key: 'triggers', label: 'Triggers & Rules', icon: IconBolt },
    { key: 'notifications', label: 'Notifications', icon: IconBell },
  ],
};

/**
 * The dashboard menu: a small three-lines handle pinned just below the
 * navbar's top-left corner — touching it drops down every page by name,
 * grouped by module, with Settings and sign-out at the bottom. Closes on
 * pick, outside tap or Escape.
 */
export function NavBarMenu({ page, onSignOut }: { page: PageKey; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const { outreach } = useWorkspaceStatus();
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getCurrentUser().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const badgeFor = (key: PageKey): number => {
    if (key === 'approvals') return outreach?.drafts ?? 0;
    if (key === 'replies') return outreach?.repliesNeedingAttention ?? 0;
    return 0;
  };

  const canManage = user?.role === 'owner' || user?.role === 'admin';
  const workspaceName = user?.workspace?.name ?? 'Your workspace';
  const workspaceInitial = workspaceName.trim().charAt(0).toUpperCase() || 'W';
  const roleLabel = user ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : '';

  return (
    <div className="navbar-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`navbar-menu-btn${open ? ' is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Open menu"
        title="Navigation menu"
      >
        <svg viewBox="0 0 18 14" width="18" height="14" aria-hidden>
          <path d="M1.5 2h15M1.5 7h15M1.5 12h15" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div className="navbar-menu" role="menu" aria-label="Main menu">
          <div className="navbar-menu-head">
            <span className="navbar-menu-ws-avatar" aria-hidden="true">
              {workspaceInitial}
            </span>
            <div className="navbar-menu-ws-info">
              <strong>{workspaceName}</strong>
              {roleLabel && <span className="navbar-menu-role-pill">{roleLabel}</span>}
            </div>
          </div>

          <div className="navbar-menu-grid">
            {MODULE_ORDER.map((mod) => (
              <div className="navbar-menu-group" key={mod} role="presentation">
                <div className="navbar-menu-group-label">{MODULE_LABELS[mod]}</div>
                <div className="navbar-menu-group-list">
                  {MODULE_NAV[mod].map(({ key, label, icon: Icon }) => {
                    const count = badgeFor(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        role="menuitem"
                        className={`navbar-menu-item${page === key ? ' active' : ''}`}
                        aria-current={page === key ? 'page' : undefined}
                        onClick={() => {
                          setOpen(false);
                          navigate(key);
                        }}
                      >
                        <span className="navbar-menu-icon-tile" aria-hidden="true">
                          <Icon size={15} />
                        </span>
                        <span className="navbar-menu-item-label">{label}</span>
                        {count > 0 && (
                          <span className="nav-badge" aria-label={`${fmtNumber(count)} need you`}>
                            {count > 99 ? '99+' : fmtNumber(count)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="navbar-menu-foot">
            {canManage ? (
              <button
                type="button"
                role="menuitem"
                className={`navbar-menu-foot-btn${page === 'settings' ? ' active' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('settings');
                }}
              >
                <IconSettings size={15} />
                <span>Settings</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              role="menuitem"
              className="navbar-menu-foot-btn navbar-menu-signout"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
            >
              <IconLogout size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
