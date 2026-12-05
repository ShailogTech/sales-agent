import { useEffect, useState } from 'react';
import {
  IconArrowLeft,
  IconBell,
  IconBolt,
  IconBranch,
  IconBuilding,
  IconChat,
  IconChatbot,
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
import { getCurrentUser } from '../lib/api';
import type { CurrentUser } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { moduleForPage, navigate } from '../lib/router';
import { useWorkspaceStatus } from '../lib/status';
import type { ModuleKey, PageKey } from '../lib/types';

interface NavEntry {
  key: PageKey;
  label: string;
  icon: (p: IconProps) => JSX.Element;
  tag?: string;
}

const MODULE_LABELS: Record<ModuleKey, string> = {
  leads: 'Leads Automation',
  sales: 'Sales Automation',
  process: 'Process Automation',
};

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
    { key: 'calls', label: 'Calls', icon: IconPhone, tag: 'Soon' },
    { key: 'integrations', label: 'LinkedIn & Apps', icon: IconPlug },
  ],
  process: [
    { key: 'conversations', label: 'Conversations', icon: IconChat },
    { key: 'replies', label: 'Replies', icon: IconInbox },
    { key: 'triggers', label: 'Triggers', icon: IconBolt },
    { key: 'notifications', label: 'Notifications', icon: IconBell },
  ],
};

export function Sidebar({
  page,
  open,
  onClose,
  onBackToHome,
  onSignOut,
}: {
  page: PageKey;
  open: boolean;
  onClose: () => void;
  demo: boolean;
  onBackToHome?: () => void;
  onSignOut: () => void;
}) {
  const { outreach } = useWorkspaceStatus();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const waiting = outreach?.drafts ?? 0;
  const unreadReplies = outreach?.repliesNeedingAttention ?? 0;
  const activeMod = moduleForPage(page);
  const items = MODULE_NAV[activeMod];
  const canManage = user?.role === 'owner' || user?.role === 'admin';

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
    return 0;
  };

  return (
    <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Main navigation">
      {onBackToHome && (
        <button
          type="button"
          className="sidebar-back-home"
          onClick={() => {
            onClose();
            onBackToHome();
          }}
          aria-label="Back to home"
          title="Back to home page"
        >
          <IconArrowLeft size={15} />
          <span>Back to home</span>
        </button>
      )}
      <button
        className="sidebar-brand"
        onClick={() => {
          navigate('home');
          onClose();
        }}
        aria-label="Go to Home"
      >
        <img src="/warmpulse-logo.svg" alt="" className="brand-logo" />
        <span className="brand-name">WarmPulse</span>
      </button>
      <div className="workspace-badge" title="Your company workspace. Everything here is private to it.">
        <small>{MODULE_LABELS[activeMod]}</small>
        <strong>{user?.workspace?.name ?? 'Your workspace'}</strong>
      </div>

      <nav className="side-nav" aria-label={MODULE_LABELS[activeMod]}>
        {items.map(({ key, label, icon: Icon, tag }) => {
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
              <Icon size={18} />
              <span>{label}</span>
              {tag && <span className="nav-tag-pill">{tag}</span>}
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
        <button
          className={`nav-item side-chatbot${page === 'assistant' ? ' active' : ''}`}
          onClick={() => {
            navigate('assistant');
            onClose();
          }}
          aria-current={page === 'assistant' ? 'page' : undefined}
        >
          <span className="side-chatbot-logo" aria-hidden>
            <IconChatbot size={17} />
          </span>
          <span>Assistant</span>
        </button>
        {canManage && (
          <button
            className={`nav-item${page === 'settings' ? ' active' : ''}`}
            onClick={() => {
              navigate('settings');
              onClose();
            }}
            aria-current={page === 'settings' ? 'page' : undefined}
          >
            <IconSettings size={18} />
            <span>Settings</span>
          </button>
        )}
        <div className="sidebar-user">
          <span className="avatar" aria-hidden>
            {(user?.name ?? '··').slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong>{user?.name ?? 'Signed in'}</strong>
            <small>{user ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : ''}</small>
          </div>
        </div>
        {/* every role can change how dates and numbers read — Members never see Settings */}
        <FormatButton />
        <button className="nav-item side-logout" onClick={onSignOut} aria-label="Sign out" title="Sign out">
          <IconLogout size={18} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
