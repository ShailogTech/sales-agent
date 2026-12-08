import { useMemo } from 'react';
import { getIntegrations, getSettings, getTasks, getWhatsAppStatus } from '../lib/api';
import { fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import { leadFetchBlock, leadFetchFixSection, useWorkspaceStatus } from '../lib/status';

const CALL_PROVIDERS = new Set(['asterisk_freepbx', 'exotel', 'vobiz', 'telnyx', 'plivo']);

export function RightRail() {
  const status = useWorkspaceStatus();
  const integrations = useAsync(getIntegrations, [status.cycleVersion], { keepStale: true });
  const settings = useAsync(getSettings, [status.cycleVersion], { keepStale: true });
  const waStatus = useAsync(() => getWhatsAppStatus(false), [status.cycleVersion], { keepStale: true });
  const openTasks = useAsync(() => getTasks('open'), [status.cycleVersion], { keepStale: true });

  const block = leadFetchBlock(status.pipeline);
  const icpReady = !block;
  const emailReady = !!status.outreach?.smtpConfigured || (status.outreach?.mailboxes?.length ?? 0) > 0;
  const waReady = !!settings.data?.whatsapp?.enabled && !!waStatus.data?.connected;
  const conns = integrations.data ?? [];
  const callReady = conns.some((c) => CALL_PROVIDERS.has(c.provider) && c.enabled);
  const crmReady = conns.some((c) => c.provider === 'twenty_crm' && c.enabled);

  const systems = useMemo(
    () => [
      {
        key: 'icp',
        label: 'Business & targeting',
        color: '#38bdf8',
        ready: icpReady,
        value: icpReady ? 'Ready' : 'Setup',
        go: () => navigate('settings', block ? leadFetchFixSection(block) : 'business'),
      },
      {
        key: 'email',
        label: 'Email & warmup',
        color: '#22c55e',
        ready: emailReady,
        value: emailReady ? `${fmtNumber(status.outreach?.mailboxes?.length || 1)} active` : 'Setup',
        go: () => navigate('settings', 'email'),
      },
      {
        key: 'whatsapp',
        label: 'WhatsApp (OpenWA)',
        color: '#a855f7',
        ready: waReady,
        value: waReady ? 'Paired' : 'Setup',
        go: () => navigate('whatsapp', 'connection'),
      },
      {
        key: 'calls',
        label: 'Voice calling (PBX)',
        color: '#f97316',
        ready: callReady,
        value: callReady ? 'Live' : 'Setup',
        go: () => navigate('calls', 'setup'),
      },
      {
        key: 'crm',
        label: 'Twenty CRM sync',
        color: '#ec4899',
        ready: crmReady,
        value: crmReady ? 'Synced' : 'Setup',
        go: () => navigate('integrations', 'crms'),
      },
    ],
    [icpReady, emailReady, waReady, callReady, crmReady, block, status.outreach?.mailboxes?.length],
  );

  const readyCount = systems.filter((s) => s.ready).length;
  const pct = Math.round((readyCount / systems.length) * 100);
  const firstUnconfigured = systems.find((s) => !s.ready);

  // Semi-circle gauge geometry (r = 66, arc length = pi * r = 207.35)
  const arcLen = Math.PI * 66;
  const segLen = arcLen / systems.length - 4;

  const waitingDrafts = status.outreach?.drafts ?? 0;
  const unreadReplies = status.outreach?.repliesNeedingAttention ?? 0;
  const failedDrafts = status.outreach?.failed ?? 0;
  const taskCount = openTasks.data?.length ?? 0;

  const queueItems = useMemo(() => {
    const list: {
      key: string;
      title: string;
      sub: string;
      statusText: string;
      cta: string;
      tone: 'danger' | 'accent' | 'info' | 'success';
      fillPct: number;
      onClick: () => void;
    }[] = [];

    if (!emailReady) {
      list.push({
        key: 'cfg-email',
        title: 'Outbound mailbox',
        sub: 'Required before emails can deliver',
        statusText: 'Not configured',
        cta: 'Configure',
        tone: 'danger',
        fillPct: 100,
        onClick: () => navigate('settings', 'email'),
      });
    }
    if (!callReady) {
      list.push({
        key: 'cfg-calls',
        title: 'Asterisk / SIP carrier',
        sub: 'Calls stay queued until connected',
        statusText: 'Not configured',
        cta: 'Configure',
        tone: 'accent',
        fillPct: 70,
        onClick: () => navigate('calls', 'setup'),
      });
    }
    if (failedDrafts > 0) {
      list.push({
        key: 'failed-mail',
        title: 'Delivery issue detected',
        sub: `${fmtNumber(failedDrafts)} outbound email failed`,
        statusText: 'Needs retry',
        cta: 'Fix',
        tone: 'danger',
        fillPct: 90,
        onClick: () => navigate('approvals'),
      });
    }
    if (waitingDrafts > 0) {
      list.push({
        key: 'drafts',
        title: 'Outbound approvals',
        sub: `${fmtNumber(waitingDrafts)} tailored drafts waiting`,
        statusText: `${fmtNumber(waitingDrafts)} pending`,
        cta: 'Review',
        tone: 'info',
        fillPct: Math.min(100, 25 + waitingDrafts * 10),
        onClick: () => navigate('approvals'),
      });
    }
    if (unreadReplies > 0) {
      list.push({
        key: 'replies',
        title: 'Prospect replies',
        sub: `${fmtNumber(unreadReplies)} thread needs your response`,
        statusText: 'Unread',
        cta: 'Reply',
        tone: 'success',
        fillPct: 65,
        onClick: () => navigate('replies'),
      });
    }
    if (taskCount > 0) {
      list.push({
        key: 'tasks',
        title: 'Manual outreach tasks',
        sub: `${fmtNumber(taskCount)} open LinkedIn / call step`,
        statusText: `${fmtNumber(taskCount)} open`,
        cta: 'Open',
        tone: 'info',
        fillPct: Math.min(100, 20 + taskCount * 15),
        onClick: () => navigate('tasks'),
      });
    }
    if (!waReady && list.length < 4) {
      list.push({
        key: 'cfg-wa',
        title: 'WhatsApp QR pairing',
        sub: 'Pair OpenWA to send WhatsApp steps',
        statusText: 'Unpaired',
        cta: 'Pair QR',
        tone: 'accent',
        fillPct: 45,
        onClick: () => navigate('whatsapp', 'connection'),
      });
    }
    return list.slice(0, 4);
  }, [emailReady, callReady, waReady, failedDrafts, waitingDrafts, unreadReplies, taskCount]);

  return (
    <aside className="v30-right-rail" aria-label="Workspace readiness and action queue">
      {/* Top Card: System Readiness Gauge (mirrors V30 Revenue Target gauge card) */}
      <section className="v30-rail-card">
        <div className="v30-rail-head">
          <strong>Workspace setup</strong>
          <span className="v30-rail-pill">{fmtNumber(pct)}% live</span>
        </div>

        <div className="v30-gauge-wrap">
          <svg viewBox="0 0 160 96" className="v30-gauge-svg" aria-hidden>
            <path
              d="M 14 84 A 66 66 0 0 1 146 84"
              fill="none"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="11"
              strokeLinecap="round"
            />
            {systems.map((sys, idx) => {
              if (!sys.ready) return null;
              const offset = -(idx * (arcLen / systems.length));
              return (
                <path
                  key={sys.key}
                  d="M 14 84 A 66 66 0 0 1 146 84"
                  fill="none"
                  stroke={sys.color}
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={`${segLen} ${arcLen}`}
                  strokeDashoffset={offset}
                />
              );
            })}
          </svg>
          <div className="v30-gauge-center">
            <strong>{fmtNumber(readyCount)}/{fmtNumber(systems.length)}</strong>
            <small>channels configured</small>
          </div>
        </div>

        <p className="v30-gauge-sub">
          {firstUnconfigured
            ? `Next: configure ${firstUnconfigured.label.toLowerCase()}`
            : 'All outreach & CRM channels active'}
        </p>

        <ul className="v30-sys-list">
          {systems.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                className={`v30-sys-row${s.ready ? '' : ' is-missing'}`}
                onClick={s.go}
                title={s.ready ? `Open ${s.label}` : `Configure ${s.label}`}
              >
                <span className="v30-sys-dot" style={{ background: s.ready ? s.color : 'rgba(255,255,255,0.22)' }} />
                <span className="v30-sys-name">{s.label}</span>
                <strong className={`v30-sys-val${s.ready ? ' is-ok' : ' is-setup'}`}>
                  {s.ready ? s.value : 'Configure →'}
                </strong>
              </button>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="btn btn-primary v30-rail-cta"
          onClick={() => (firstUnconfigured ? firstUnconfigured.go() : navigate('integrations'))}
        >
          {firstUnconfigured ? `Configure ${firstUnconfigured.label}` : 'Manage integrations'}
        </button>
      </section>

      {/* Bottom Card: Live Action Queue (mirrors V30 Signatures waiting card) */}
      <section className="v30-rail-card">
        <div className="v30-rail-head">
          <strong>Action queue</strong>
          <span className="v30-rail-pill">
            {fmtNumber(queueItems.length)} waiting
          </span>
        </div>

        {queueItems.length === 0 ? (
          <div className="v30-queue-empty">
            Everything is configured and clear. Run a customer search or review your pipeline.
          </div>
        ) : (
          <ul className="v30-queue-list">
            {queueItems.map((item) => (
              <li key={item.key} className="v30-queue-item">
                <div className="v30-queue-top">
                  <div className="v30-queue-copy">
                    <strong>{item.title}</strong>
                    <small>{item.sub}</small>
                  </div>
                  <div className="v30-queue-right">
                    <span className={`v30-queue-status is-${item.tone}`}>{item.statusText}</span>
                    <button type="button" className="v30-queue-btn" onClick={item.onClick}>
                      {item.cta}
                    </button>
                  </div>
                </div>
                <div className="v30-queue-bar">
                  <span className={`is-${item.tone}`} style={{ width: `${item.fillPct}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          className="v30-rail-more"
          onClick={() => navigate(waitingDrafts > 0 ? 'approvals' : 'notifications')}
        >
          Show all ›
        </button>
      </section>
    </aside>
  );
}
