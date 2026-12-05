import { useEffect, useState } from 'react';
import { IconArrowLeft, IconBuilding, IconChatbot, IconCheck, IconFlame, IconHome, IconMail, IconLogout, IconPulse, IconSettings } from './icons';
import type { IconProps } from './icons';
import { FormatButton } from './FormatCard';
import { getCurrentUser } from '../lib/api';
import type { CurrentUser } from '../lib/api';
import { navigate } from '../lib/router';
import { useWorkspaceStatus } from '../lib/status';
import type { PageKey } from '../lib/types';

const NAV: { key: PageKey; label: string; icon: (p: IconProps) => JSX.Element }[] = [
  { key: 'home', label: 'Home', icon: IconHome },
  { key: 'todo', label: 'To Do', icon: IconCheck },
  { key: 'leads', label: 'Leads', icon: IconBuilding },
  { key: 'activity', label: 'Activity', icon: IconPulse },
  { key: 'warmup', label: 'Warmup', icon: IconFlame },
  { key: 'mail', label: 'Mail', icon: IconMail },
  { key: 'settings', label: 'Settings', icon: IconSettings },
];

export function Sidebar({
  page,
  open,
  onClose,
  demo,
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
  const todoBadge = waiting + unreadReplies;

  useEffect(() => {
    getCurrentUser().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
        <small>Workspace</small>
        <strong>{user?.workspace?.name ?? 'Your workspace'}</strong>
      </div>

      <nav className="side-nav">
        {NAV.filter(({ key }) => key !== 'settings' || user?.role === 'owner' || user?.role === 'admin').map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            className={`nav-item${page === key ? ' active' : ''}`}
            onClick={() => {
              navigate(key);
              onClose(); // collapse the mobile drawer after a selection
            }}
            aria-current={page === key ? 'page' : undefined}
          >
            <Icon size={18} />
            <span>{label}</span>
            {key === 'todo' && todoBadge > 0 && (
              <span className="nav-badge" aria-label={`${todoBadge} items need you`}>
                {todoBadge > 99 ? '99+' : todoBadge}
              </span>
            )}
          </button>
        ))}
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
        {/* full-width sign-out row, same conventions as the nav items above */}
        <button className="nav-item side-logout" onClick={onSignOut} aria-label="Sign out" title="Sign out">
          <IconLogout size={18} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
