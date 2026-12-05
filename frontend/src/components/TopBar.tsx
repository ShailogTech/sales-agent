import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AutopilotPill } from './AutopilotPill';
import { IconArrowLeft } from './icons';
import { getNotifications, markNotificationRead } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { moduleForPage, navigate, navigateModule } from '../lib/router';
import { leadFetchBlock, searchCooldownOf, useWorkspaceStatus, waitWords } from '../lib/status';
import type { ModuleKey, PageKey, WorkspaceNotificationItem } from '../lib/types';

const TITLES: Record<PageKey, string> = {
  home: 'Home',
  todo: 'Approvals',
  leads: 'Leads',
  approvals: 'Approvals',
  activity: 'Activity',
  warmup: 'Warmup',
  mail: 'Mailbox',
  followups: 'Follow-ups & Sequences',
  tasks: 'Tasks',
  whatsapp: 'WhatsApp (OpenWA)',
  calls: 'Call Integration',
  integrations: 'LinkedIn & Integrations',
  conversations: 'Conversations',
  replies: 'Replies',
  triggers: 'Triggers & Rules',
  notifications: 'Notifications',
  assistant: 'Assistant',
  settings: 'Settings',
};

const MODULES: { key: ModuleKey; label: string; shortLabel: string }[] = [
  { key: 'leads', label: 'Leads Automation', shortLabel: 'Leads' },
  { key: 'sales', label: 'Sales Automation', shortLabel: 'Sales' },
  { key: 'process', label: 'Process Automation', shortLabel: 'Process' },
];

interface NotificationItem {
  key: string;
  label: string;
  detail: string;
  onClick: () => void;
}

function NotificationBell() {
  const { outreach, finishedSearch, warmupUnread, clearFinishedSearch } = useWorkspaceStatus();
  const [open, setOpen] = useState(false);
  const [persisted, setPersisted] = useState<WorkspaceNotificationItem[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const pull = () => {
      getNotifications(true)
        .then((res) => {
          if (alive) setPersisted(res.items.slice(0, 6));
        })
        .catch(() => {});
    };
    pull();
    const id = window.setInterval(pull, 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items: NotificationItem[] = [];
  const coldCount = outreach?.coldDrafts ?? outreach?.drafts ?? 0;
  const followupCount = outreach?.followupDrafts ?? 0;
  const interestedCount = outreach?.interestedReplies ?? 0;
  const pausedMailboxes = (outreach?.mailboxes ?? []).filter((m) => m.paused);

  if (coldCount > 0) {
    items.push({
      key: 'emails-approval',
      label: `${fmtNumber(coldCount)} email${coldCount === 1 ? '' : 's'} waiting for approval`,
      detail: 'Open Approvals',
      onClick: () => navigate('approvals'),
    });
  }
  if (followupCount > 0) {
    items.push({
      key: 'followup-approval',
      label: `${fmtNumber(followupCount)} follow-up${followupCount === 1 ? '' : 's'} to approve`,
      detail: 'Open Approvals',
      onClick: () => navigate('approvals'),
    });
  }
  if (interestedCount > 0) {
    items.push({
      key: 'interested-reply',
      label: `${fmtNumber(interestedCount)} repl${interestedCount === 1 ? 'y' : 'ies'} from interested prospect${interestedCount === 1 ? '' : 's'}`,
      detail: 'Open Replies',
      onClick: () => navigate('replies'),
    });
  }
  if (pausedMailboxes.length > 0) {
    const label =
      pausedMailboxes.length === 1
        ? `Paused mailbox: ${pausedMailboxes[0].fromEmail}`
        : `${fmtNumber(pausedMailboxes.length)} paused mailboxes`;
    items.push({
      key: 'paused-mailbox',
      label,
      detail: 'Open Settings → Mailboxes & speed',
      onClick: () => navigate('settings', 'mailboxes'),
    });
  }
  if (finishedSearch) {
    const prefix = finishedSearch.count > 1 ? `${fmtNumber(finishedSearch.count)} searches finished` : 'Search finished';
    items.push({
      key: 'finished-search',
      label: `${prefix}: ${fmtNumber(finishedSearch.leadsCreated)} new compan${finishedSearch.leadsCreated === 1 ? 'y' : 'ies'}, ${fmtNumber(finishedSearch.draftsCreated)} email${finishedSearch.draftsCreated === 1 ? '' : 's'}`,
      detail: 'Open Leads',
      onClick: () => {
        clearFinishedSearch();
        navigate('leads');
      },
    });
  }
  if (warmupUnread > 0) {
    items.push({
      key: 'warmup-alerts',
      label: `${fmtNumber(warmupUnread)} unread warmup alert${warmupUnread === 1 ? '' : 's'}`,
      detail: 'Open Warmup',
      onClick: () => navigate('warmup'),
    });
  }
  for (const n of persisted) {
    items.push({
      key: `notif-${n.id}`,
      label: n.title,
      detail: n.body || 'Open Notifications',
      onClick: () => {
        void markNotificationRead(n.id);
        setPersisted((prev) => prev.filter((x) => x.id !== n.id));
        navigate((n.linkPage as PageKey) || 'notifications', n.linkSub || '');
      },
    });
  }

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="notif-btn"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${items.length > 0 ? ` (${fmtNumber(items.length)})` : ''}`}
        aria-expanded={open}
        title="Notifications"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {items.length > 0 && <span className="notif-badge">{fmtNumber(items.length)}</span>}
      </button>

      {open && (
        <div className="notif-popover" role="menu" aria-label="Notifications">
          <div className="notif-head">
            <strong>Needs you</strong>
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setOpen(false);
                navigate('notifications');
              }}
            >
              View all
            </button>
          </div>
          {items.length === 0 ? (
            <div className="notif-empty">You're all caught up.</div>
          ) : (
            <ul className="notif-list">
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    className="notif-item"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      item.onClick();
                    }}
                  >
                    <strong>{item.label}</strong>
                    <small>{item.detail}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function TopBar({
  page,
  onMenu,
  demo,
  onBackToHome,
}: {
  page: PageKey;
  onMenu: () => void;
  demo: boolean;
  onBackToHome?: () => void;
}) {
  const { pipeline, startCycle } = useWorkspaceStatus();
  const running = !!pipeline?.cycleRunning;
  const gate = leadFetchBlock(pipeline);
  const cooldown = searchCooldownOf(pipeline);
  const waitHint = cooldown && !running ? waitWords(cooldown.inMinutes) : '';
  const activeModule = moduleForPage(page);

  return (
    <header className="topbar">
      <button className="menu-btn" onClick={onMenu} aria-label="Open navigation">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      {onBackToHome && (
        <button type="button" className="topbar-home" onClick={onBackToHome} aria-label="Back to home">
          <IconArrowLeft size={14} />
          <span>Home</span>
        </button>
      )}
      <div className="topbar-title">{TITLES[page]}</div>

      {/* 3-Module Top Switcher: Leads Automation · Sales Automation · Process Automation */}
      <nav className="module-switcher" aria-label="Automation modules">
        {MODULES.map((m) => {
          const isCurrent = activeModule === m.key;
          return (
            <button
              key={m.key}
              type="button"
              className={`module-switch-btn${isCurrent ? ' is-active' : ''}`}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={() => navigateModule(m.key)}
            >
              {isCurrent && (
                <motion.span
                  layoutId="topModuleActivePill"
                  className="module-switch-bg"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <span className="module-switch-full">{m.label}</span>
              <span className="module-switch-short">{m.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <div className="topbar-actions">
        <AutopilotPill demo={demo} compact />
        <NotificationBell />
        <button
          className="btn btn-primary btn-sm topbar-run"
          onClick={() => void startCycle()}
          disabled={running || demo || !pipeline || !!gate}
          title={
            running
              ? 'A search is already running'
              : gate
                ? gate.message
                : waitHint
                  ? `The search engines are still resting, so a search now may find nothing. Try again ${waitHint}.`
                  : 'Find and research new customers now'
          }
        >
          {running ? 'Searching…' : 'Find new customers'}
        </button>
      </div>
    </header>
  );
}
