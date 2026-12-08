import { useEffect, useMemo, useState } from 'react';
import { promptConfigure, SetupPromptCard } from '../components/ConfigGate';
import { LeadDrawer } from '../components/LeadDrawer';
import { EmptyState, LoadError, Skeleton } from '../components/feedback';
import {
  getCalls,
  getCurrentUser,
  getDrafts,
  getIntegrations,
  getLeads,
  getPipelineRuns,
  getReplies,
  getTasks,
  getWhatsAppMessages,
} from '../lib/api';
import type { CurrentUser } from '../lib/api';
import { fmtDate, fmtNumber, greeting, timeAgo } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import { leadFetchBlock, leadFetchFixSection, useWorkspaceStatus } from '../lib/status';
import type { Lead } from '../lib/types';

const AVATAR_TONES = ['#38bdf8', '#22c55e', '#818cf8', '#f97316', '#ec4899', '#eab308'];

function buildSmoothPath(values: number[], width: number, height: number, padY = 18): { line: string; area: string; peakIdx: number; coords: { x: number; y: number; v: number }[] } {
  const safe = values.length >= 2 ? values : [0, values[0] ?? 0, (values[0] ?? 0) + 2, values[0] ?? 1, (values[0] ?? 0) + 4, values[0] ?? 2];
  const maxV = Math.max(1, ...safe);
  const stepX = width / Math.max(1, safe.length - 1);
  const usableH = height - padY * 2;
  let peakIdx = 0;
  const coords = safe.map((v, i) => {
    if (v >= safe[peakIdx]) peakIdx = i;
    return {
      x: Math.round(i * stepX * 10) / 10,
      y: Math.round((height - padY - (v / maxV) * usableH) * 10) / 10,
      v,
    };
  });

  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = Math.round(((p0.x + p1.x) / 2) * 10) / 10;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  const last = coords[coords.length - 1];
  const area = `${d} L ${last.x} ${height} L ${coords[0].x} ${height} Z`;
  return { line: d, area, peakIdx, coords };
}

/** HOME — Admin Dashboard V30 Spatial Overview with stage tiles, spline velocity chart, channel bars & live list. */
export function HomePage() {
  const status = useWorkspaceStatus();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [rangeMode, setRangeMode] = useState<'6R' | '12R'>('12R');
  const [filterHighFit, setFilterHighFit] = useState(false);
  const [openLead, setOpenLead] = useState<Lead | null>(null);

  useEffect(() => {
    getCurrentUser().then(setUser).catch(() => setUser(null));
  }, []);

  const leads = useAsync(getLeads, [status.cycleVersion], { keepStale: true });
  const drafts = useAsync(getDrafts, [status.cycleVersion], { keepStale: true });
  const replies = useAsync(getReplies, [status.cycleVersion], { keepStale: true });
  const tasks = useAsync(() => getTasks('open'), [status.cycleVersion], { keepStale: true });
  const calls = useAsync(getCalls, [status.cycleVersion], { keepStale: true });
  const waMsgs = useAsync(() => getWhatsAppMessages(), [status.cycleVersion], { keepStale: true });
  const runs = useAsync(getPipelineRuns, [status.cycleVersion], { keepStale: true });
  const integrations = useAsync(getIntegrations, [status.cycleVersion], { keepStale: true });

  const leadList = leads.data ?? [];
  const draftList = drafts.data ?? [];
  const replyList = replies.data ?? [];
  const openTasks = tasks.data ?? [];
  const callList = calls.data ?? [];
  const waList = waMsgs.data ?? [];
  const runList = runs.data ?? [];
  const connList = integrations.data ?? [];

  const goodFits = leadList.filter((l) => l.profiled !== false && l.score >= 65).length;
  const sentEmails = draftList.filter((d) => d.status === 'Sent').length;
  const waiting = (status.outreach?.drafts ?? 0) + (status.outreach?.failed ?? 0);
  const meetings = replyList.filter((r) => r.status === 'Meeting booked').length;
  const unreadReplies = status.outreach?.repliesNeedingAttention ?? 0;

  const block = leadFetchBlock(status.pipeline);
  const emailConfigured = !!status.outreach?.smtpConfigured || (status.outreach?.mailboxes?.length ?? 0) > 0;
  const callConfigured = connList.some(
    (c) => ['asterisk_freepbx', 'exotel', 'vobiz', 'telnyx', 'plivo'].includes(c.provider) && c.enabled,
  );
  const crmConfigured = connList.some((c) => c.provider === 'twenty_crm' && c.enabled);

  const stageTiles = [
    {
      key: 'leads',
      label: 'Leads',
      count: leadList.length,
      sub: `${fmtNumber(goodFits)} qualified`,
      active: false,
      won: false,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3l2.6 5.4L20 11l-5.4 2.6L12 19l-2.6-5.4L4 11l5.4-2.6L12 3z" />
        </svg>
      ),
      onClick: () => navigate('leads'),
    },
    {
      key: 'qualified',
      label: 'High-fit',
      count: goodFits,
      sub: 'Score 65+',
      active: false,
      won: false,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 12.5l2.3 2.3 4.7-4.8" />
        </svg>
      ),
      onClick: () => navigate('leads', 'board'),
    },
    {
      key: 'approvals',
      label: 'Approvals',
      count: waiting,
      sub: emailConfigured ? 'Ready to send' : 'Setup mailbox',
      active: waiting > 0,
      won: false,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M9 15h6M9 11h3" />
        </svg>
      ),
      onClick: () => navigate('approvals'),
    },
    {
      key: 'outreach',
      label: 'Outreach',
      count: sentEmails + waList.length,
      sub: `${fmtNumber(sentEmails)} email · ${fmtNumber(waList.length)} WA`,
      active: false,
      won: false,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
        </svg>
      ),
      onClick: () => navigate('followups'),
    },
    {
      key: 'calls',
      label: 'Voice calls',
      count: callList.length,
      sub: callConfigured ? 'PBX active' : 'Setup carrier',
      active: false,
      won: false,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
        </svg>
      ),
      onClick: () => {
        if (!callConfigured) {
          promptConfigure({
            title: 'Voice calling is not configured yet',
            description: 'Connect Asterisk 22 + FreePBX 17, Exotel, Vobiz, Telnyx, or Plivo to place live outbound calls.',
            ctaLabel: 'Configure calling now',
            onConfigure: () => navigate('calls', 'setup'),
            secondaryLabel: 'Open dialer anyway',
            onSecondary: () => navigate('calls'),
          });
          return;
        }
        navigate('calls');
      },
    },
    {
      key: 'won',
      label: 'Booked',
      count: meetings + replyList.length,
      sub: `${fmtNumber(meetings)} meetings`,
      active: false,
      won: true,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
          <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" />
        </svg>
      ),
      onClick: () => navigate('replies'),
    },
  ];

  const sliceCount = rangeMode === '6R' ? 6 : 12;
  const chartSeries = useMemo(() => {
    const recent = [...runList].slice(0, sliceCount).reverse();
    if (recent.length >= 2) {
      return recent.map((r) => (r.leadsCreated ?? 0) + (r.draftsCreated ?? 0) + (r.potentialsCreated ?? 0));
    }
    const base = Math.max(2, leadList.length);
    return [
      Math.round(base * 0.25),
      Math.round(base * 0.62),
      Math.round(base * 0.44),
      Math.round(base * 0.52),
      Math.round(base * 0.88),
      Math.round(base * 0.71),
      base,
    ];
  }, [runList, sliceCount, leadList.length]);

  const spline = useMemo(() => buildSmoothPath(chartSeries, 480, 148), [chartSeries]);

  const channelBars = useMemo(() => {
    const emailTotal = draftList.length + replyList.length;
    const liTotal = openTasks.filter((t) => t.channel === 'linkedin').length + leadList.filter((l) => !!l.linkedinUrl).length;
    const waTotal = waList.length;
    const callTotal = callList.length;
    const crmTotal = leadList.filter((l) => !!l.twentyCompanyId).length;
    const maxC = Math.max(1, emailTotal, liTotal, waTotal, callTotal, crmTotal);
    return [
      {
        key: 'email',
        label: 'Email outreach',
        count: emailTotal,
        pct: Math.max(8, Math.round((emailTotal / maxC) * 100)),
        configured: emailConfigured,
        go: () => (emailConfigured ? navigate('approvals') : navigate('settings', 'email')),
      },
      {
        key: 'linkedin',
        label: 'LinkedIn sync',
        count: liTotal,
        pct: Math.max(8, Math.round((liTotal / maxC) * 100)),
        configured: true,
        go: () => navigate('integrations', 'linkedin'),
      },
      {
        key: 'whatsapp',
        label: 'WhatsApp OpenWA',
        count: waTotal,
        pct: Math.max(8, Math.round((waTotal / maxC) * 100)),
        configured: waTotal > 0,
        go: () => navigate('whatsapp'),
      },
      {
        key: 'calls',
        label: 'Voice calls',
        count: callTotal,
        pct: Math.max(8, Math.round((callTotal / maxC) * 100)),
        configured: callConfigured,
        go: () => (callConfigured ? navigate('calls') : navigate('calls', 'setup')),
      },
      {
        key: 'crm',
        label: 'Twenty CRM',
        count: crmTotal,
        pct: Math.max(8, Math.round((crmTotal / maxC) * 100)),
        configured: crmConfigured,
        go: () => navigate('integrations', 'crms'),
      },
    ];
  }, [draftList.length, replyList.length, openTasks, leadList, waList.length, callList.length, emailConfigured, callConfigured, crmConfigured]);

  const priorityLeads = useMemo(() => {
    const filtered = filterHighFit ? leadList.filter((l) => l.score >= 65) : leadList;
    return [...filtered].sort((a, b) => b.score - a.score).slice(0, 6);
  }, [leadList, filterHighFit]);

  const handleFindCustomers = () => {
    if (block) {
      promptConfigure({
        title: 'Finish workspace setup to find customers',
        description: block.message,
        ctaLabel: 'Configure now',
        onConfigure: () => navigate('settings', leadFetchFixSection(block)),
      });
      return;
    }
    void status.startCycle();
  };

  const firstName = user?.name ? user.name.split(/\s+/)[0] : '';

  return (
    <div className="page v30-home">
      {/* V30 Hero Header Row */}
      <header className="v30-hero-row">
        <div>
          <h1 className="v30-hero-title">
            {greeting()}{firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="v30-hero-sub">
            {fmtDate(new Date().toISOString())} · {fmtNumber(openTasks.length)} tasks open · {fmtNumber(unreadReplies)} unread replies
          </p>
        </div>
        <div className="v30-hero-kpis">
          <div className="v30-hero-stat">
            <small>Total companies</small>
            <strong>{leads.data ? fmtNumber(leadList.length) : '—'}</strong>
          </div>
          <div className="v30-hero-stat">
            <small>Emails delivered</small>
            <strong>{drafts.data ? fmtNumber(sentEmails) : '—'}</strong>
          </div>
        </div>
      </header>

      {block && (
        <SetupPromptCard
          title="Customer discovery needs your business & targeting details"
          description={block.message}
          ctaLabel="Configure setup →"
          onConfigure={() => navigate('settings', leadFetchFixSection(block))}
        />
      )}

      {/* 1. V30 Horizontal Pipeline Stage Tiles */}
      <section className="v30-stage-grid" aria-label="Pipeline stages">
        {stageTiles.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`v30-stage-tile${t.active ? ' is-active' : ''}${t.won ? ' is-won' : ''}`}
            onClick={t.onClick}
          >
            <span className="v30-stage-count">{fmtNumber(t.count)}</span>
            <span className="v30-stage-icon">{t.icon}</span>
            <strong className="v30-stage-label">{t.label}</strong>
            <small className="v30-stage-sub">{t.sub}</small>
          </button>
        ))}
      </section>

      {/* 2. V30 2-Column Analytics: Smooth Spline Velocity + Channel Breakdown */}
      <section className="v30-mid-grid">
        <article className="v30-card v30-chart-card">
          <div className="v30-card-head">
            <div>
              <small className="v30-eyebrow">Pipeline velocity</small>
              <div className="v30-big-metric">
                <strong>{fmtNumber(leadList.length + draftList.length)}</strong>
                <span>companies &amp; tailored drafts</span>
              </div>
            </div>
            <div className="v30-seg-toggle" role="group" aria-label="Chart window">
              <button
                type="button"
                className={rangeMode === '6R' ? 'is-on' : ''}
                onClick={() => setRangeMode('6R')}
              >
                6 runs
              </button>
              <button
                type="button"
                className={rangeMode === '12R' ? 'is-on' : ''}
                onClick={() => setRangeMode('12R')}
              >
                12 runs
              </button>
            </div>
          </div>

          <div className="v30-spline-wrap">
            <svg viewBox="0 0 480 156" preserveAspectRatio="none" className="v30-spline-svg" aria-hidden>
              <defs>
                <linearGradient id="v30SplineArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f97316" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {[32, 74, 116].map((gy) => (
                <line
                  key={gy}
                  x1="0"
                  y1={gy}
                  x2="480"
                  y2={gy}
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 4"
                />
              ))}
              <path d={spline.area} fill="url(#v30SplineArea)" />
              <path d={spline.line} fill="none" stroke="#f97316" strokeWidth="2.6" strokeLinecap="round" />
              {spline.coords[spline.peakIdx] && (
                <g>
                  <circle
                    cx={spline.coords[spline.peakIdx].x}
                    cy={spline.coords[spline.peakIdx].y}
                    r="4.5"
                    fill="#181513"
                    stroke="#fb923c"
                    strokeWidth="2.5"
                  />
                </g>
              )}
            </svg>
          </div>
        </article>

        <article className="v30-card v30-source-card">
          <div className="v30-card-head">
            <div>
              <strong className="v30-card-title">Outreach by channel</strong>
              <small className="v30-card-sub">Click any channel to open or configure</small>
            </div>
          </div>

          <ul className="v30-hbar-list">
            {channelBars.map((ch) => (
              <li key={ch.key}>
                <button type="button" className="v30-hbar-row" onClick={ch.go}>
                  <span className="v30-hbar-label">{ch.label}</span>
                  <span className="v30-hbar-track">
                    <span
                      className={`v30-hbar-fill${ch.configured ? '' : ' is-unconfigured'}`}
                      style={{ width: `${ch.pct}%` }}
                    />
                  </span>
                  <strong className="v30-hbar-val">
                    {ch.configured || ch.count > 0 ? fmtNumber(ch.count) : 'Setup →'}
                  </strong>
                </button>
              </li>
            ))}
          </ul>
        </article>
      </section>

      {/* 3. V30 Bottom Clean Prospects & Approvals Table Card */}
      <section className="v30-card v30-list-card">
        <div className="v30-card-head">
          <div className="v30-title-with-count">
            <strong className="v30-card-title">Priority companies</strong>
            <span className="v30-count-pill">{fmtNumber(priorityLeads.length)}</span>
          </div>
          <div className="v30-list-actions">
            <button
              type="button"
              className={`btn btn-sm${filterHighFit ? ' btn-primary' : ''}`}
              onClick={() => setFilterHighFit((f) => !f)}
            >
              {filterHighFit ? 'High-fit (65+)' : 'Filter 65+'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => navigate('approvals')}>
              Approvals ({fmtNumber(waiting)})
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleFindCustomers}>
              {status.pipeline?.cycleRunning ? 'Searching…' : '+ Find customers'}
            </button>
          </div>
        </div>

        {leads.loading && !leads.data ? (
          <Skeleton rows={4} height={48} />
        ) : leads.error && !leads.data ? (
          <LoadError message={leads.error} onRetry={leads.reload} />
        ) : priorityLeads.length === 0 ? (
          <EmptyState title="No prospects matched yet">
            Run a search or adjust your target industries and cities in Settings to populate your pipeline.
          </EmptyState>
        ) : (
          <ul className="v30-table-rows">
            {priorityLeads.map((lead, idx) => {
              const initials = (lead.company || 'WP')
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase();
              const tone = AVATAR_TONES[idx % AVATAR_TONES.length];
              return (
                <li key={String(lead.id)}>
                  <div
                    className="v30-table-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => setOpenLead(lead)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenLead(lead);
                      }
                    }}
                  >
                    <span
                      className="v30-row-avatar"
                      style={{ background: `${tone}24`, color: tone, borderColor: `${tone}44` }}
                    >
                      {initials}
                    </span>
                    <div className="v30-row-main">
                      <strong>{lead.company}</strong>
                      <small>
                        {[lead.industry, lead.country, lead.contactEmail || lead.website]
                          .filter(Boolean)
                          .slice(0, 3)
                          .join(' · ') || 'Profiled lead'}
                      </small>
                    </div>
                    <span className="v30-row-meta">
                      <span className={`v30-dot ${lead.score >= 65 ? 'is-good' : 'is-mid'}`} />
                      {lead.discoveredAt ? timeAgo(lead.discoveredAt) : lead.discovered || 'Active'}
                    </span>
                    <strong className="v30-row-score">Fit {fmtNumber(lead.score)}</strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenLead(lead);
                      }}
                    >
                      Inspect
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {openLead && (
        <LeadDrawer
          lead={openLead}
          onClose={() => setOpenLead(null)}
          onChanged={() => {
            void leads.reload();
            void drafts.reload();
          }}
        />
      )}
    </div>
  );
}
