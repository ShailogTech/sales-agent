import { useEffect, useState } from 'react';
import {
  IconBolt,
  IconBot,
  IconBranch,
  IconBuilding,
  IconChat,
  IconCheck,
  IconFlame,
  IconHome,
  IconInbox,
  IconLogout,
  IconMail,
  IconPhone,
  IconPlug,
  IconPulse,
  IconSend,
  IconSettings,
} from './icons';
import type { IconProps } from './icons';
import { FormatButton } from './FormatCard';
import { getCurrentUser, getTasks } from '../lib/api';
import type { CurrentUser } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import { leadFetchBlock, leadFetchFixSection, useWorkspaceStatus } from '../lib/status';
import type { PageKey } from '../lib/types';

interface NavEntry {
  key: PageKey;
  label: string;
  icon: (p: IconProps) => JSX.Element;
}

const UNIFIED_NAV: NavEntry[] = [
  { key: 'home', label: 'Home', icon: IconHome },
  { key: 'leads', label: 'Leads', icon: IconBuilding },
  { key: 'approvals', label: 'Approvals', icon: IconInbox },
  { key: 'replies', label: 'Replies', icon: IconChat },
  { key: 'conversations', label: 'Conversations', icon: IconChat },
  { key: 'followups', label: 'Follow-ups', icon: IconBranch },
  { key: 'tasks', label: 'Tasks', icon: IconCheck },
  { key: 'whatsapp', label: 'WhatsApp', icon: IconSend },
  { key: 'calls', label: 'Calls', icon: IconPhone },
  { key: 'integrations', label: 'LinkedIn & Apps', icon: IconPlug },
  { key: 'triggers', label: 'Triggers', icon: IconBolt },
  { key: 'activity', label: 'Activity', icon: IconPulse },
  { key: 'assistant', label: 'Assistant', icon: IconBot },
  { key: 'warmup', label: 'Warmup', icon: IconFlame },
  { key: 'mail', label: 'Mail', icon: IconMail },
];

export function Sidebar({
  page,
  open,
  onClose,
  onSignOut,
}: {
  page: PageKey;
  open: boolean;
  onClose: () => void;
  demo: boolean;
  onBackToHome?: () => void;
  onSignOut: () => void;
}) {
  const { outreach, pipeline, cycleVersion } = useWorkspaceStatus();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const openTasks = useAsync(() => getTasks('open'), [cycleVersion], { keepStale: true });

  const waiting = outreach?.drafts ?? 0;
  const unreadReplies = outreach?.repliesNeedingAttention ?? 0;
  const taskCount = openTasks.data?.length ?? 0;
  const canManage = user?.role === 'owner' || user?.role === 'admin';
  const block = leadFetchBlock(pipeline);

  useEffect(() => {
    getCurrentUser().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const badgeFor = (key: PageKey): number => {
    if (key === 'approvals') return waiting;
    if (key === 'replies') return unreadReplies;
    if (key === 'tasks') return taskCount;
    return 0;
  };

  const wsName = user?.workspace?.name ?? 'WarmPulse';
  const initials = wsName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'WP';

  return (
    <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Main navigation">
      <button
        className="sidebar-brand v30-brand"
        onClick={() => {
          navigate('home');
          onClose();
        }}
        aria-label="Go to Home"
      >
        <span className="v30-ws-avatar" aria-hidden>{initials}</span>
        <span className="v30-ws-meta">
          <strong className="brand-name">{wsName}</strong>
          <small>WarmPulse · {user?.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'Workspace'}</small>
        </span>
      </button>

      <nav className="side-nav" aria-label="Workspace pages">
        {UNIFIED_NAV.map(({ key, label, icon: Icon }) => {
          const count = badgeFor(key);
          return (
            <button
              key={key}
              className={`nav-item${page === key ? ' active' : ''}`}
              onClick={() => {
                navigate(key);
                onClose();
              }}
              aria-current={page === key ? 'page' : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
              {count > 0 && (
                <span className="nav-badge" aria-label={`${fmtNumber(count)} items need you`}>
                  {count > 99 ? '99+' : fmtNumber(count)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-foot">
        <div className="sidebar-foot-tools">
          {canManage && (
            <button
              className={`nav-item${page === 'settings' ? ' active' : ''}`}
              onClick={() => {
                navigate('settings');
                onClose();
              }}
              aria-current={page === 'settings' ? 'page' : undefined}
            >
              <IconSettings size={17} />
              <span>Settings</span>
            </button>
          )}
          <FormatButton />
        </div>

        <button
          type="button"
          className="v30-side-status"
          onClick={() => {
            if (block) navigate('settings', leadFetchFixSection(block));
            else navigate('settings', 'schedule');
            onClose();
          }}
        >
          <span className={`v30-side-status-dot${pipeline?.autopilot && !block ? ' is-on' : ''}`} />
          <div>
            <small>{block ? 'Setup incomplete' : pipeline?.autopilot ? 'Autopilot active' : 'Autopilot paused'}</small>
            <strong>{block ? 'Click to finish setup' : user?.name ?? 'Operator'}</strong>
          </div>
        </button>

        <button
          type="button"
          className="nav-item side-logout"
          onClick={onSignOut}
          aria-label="Sign out"
        >
          <IconLogout size={16} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
