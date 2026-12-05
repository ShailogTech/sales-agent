import { useEffect, useRef, useState } from 'react';
import { AutopilotPill } from './AutopilotPill';
import { IconArrowLeft } from './icons';
import { navigate } from '../lib/router';
import { leadFetchBlock, searchCooldownOf, useWorkspaceStatus, waitWords } from '../lib/status';
import type { PageKey } from '../lib/types';

const TITLES: Record<PageKey, string> = {
  home: 'Home',
  todo: 'To Do',
  leads: 'Leads',
  activity: 'Activity',
  assistant: 'Assistant',
  warmup: 'Warmup',
  mail: 'Mailbox',
  settings: 'Settings',
};

interface NotificationItem {
  key: string;
  label: string;
  detail: string;
  onClick: () => void;
}

function NotificationBell() {
  const { outreach, finishedSearch, warmupUnread, clearFinishedSearch } = useWorkspaceStatus();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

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
      label: `${coldCount} email${coldCount === 1 ? '' : 's'} waiting for approval`,
      detail: 'Open To Do → Approvals',
      onClick: () => navigate('todo', 'approvals'),
    });
  }
  if (followupCount > 0) {
    items.push({
      key: 'followup-approval',
      label: `${followupCount} follow-up${followupCount === 1 ? '' : 's'} to approve`,
      detail: 'Open To Do → Approvals',
      onClick: () => navigate('todo', 'approvals'),
    });
  }
  if (interestedCount > 0) {
    items.push({
      key: 'interested-reply',
      label: `${interestedCount} repl${interestedCount === 1 ? 'y' : 'ies'} from interested prospect${interestedCount === 1 ? '' : 's'}`,
      detail: 'Open To Do → Replies',
      onClick: () => navigate('todo', 'replies'),
    });
  }
  if (pausedMailboxes.length > 0) {
    const label =
      pausedMailboxes.length === 1
        ? `Paused mailbox: ${pausedMailboxes[0].fromEmail}`
        : `${pausedMailboxes.length} paused mailboxes`;
    items.push({
      key: 'paused-mailbox',
      label,
      detail: 'Open Settings → Mailboxes & speed',
      onClick: () => navigate('settings', 'mailboxes'),
    });
  }
  if (finishedSearch) {
    const prefix = finishedSearch.count > 1 ? `${finishedSearch.count} searches finished` : 'Search finished';
    items.push({
      key: 'finished-search',
      label: `${prefix}: ${finishedSearch.leadsCreated} new compan${finishedSearch.leadsCreated === 1 ? 'y' : 'ies'}, ${finishedSearch.draftsCreated} email${finishedSearch.draftsCreated === 1 ? '' : 's'}`,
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
      label: `${warmupUnread} unread warmup alert${warmupUnread === 1 ? '' : 's'}`,
      detail: 'Open Warmup',
      onClick: () => navigate('warmup'),
    });
  }

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="notif-btn"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${items.length > 0 ? ` (${items.length})` : ''}`}
        aria-expanded={open}
        title="Notifications"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {items.length > 0 && <span className="notif-badge">{items.length}</span>}
      </button>

      {open && (
        <div className="notif-popover" role="menu" aria-label="Notifications">
          <div className="notif-head">
            <strong>Needs you</strong>
            {finishedSearch && (
              <button type="button" className="link-btn" onClick={clearFinishedSearch}>
                Clear search
              </button>
            )}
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
  // off, with the reason on hover, until the setup has proper data (core.lead_gate)
  const gate = leadFetchBlock(pipeline);
  // the search engines are resting after rate limits: clickable, but the hover says to wait
  const cooldown = searchCooldownOf(pipeline);
  const waitHint = cooldown && !running ? waitWords(cooldown.inMinutes) : '';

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
