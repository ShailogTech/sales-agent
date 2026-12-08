import { useMemo, useState } from 'react';
import { ApprovalQueue } from '../components/ApprovalQueue';
import { useAutopilotSummary } from '../components/AutopilotPill';
import { CycleButton } from '../components/CycleButton';
import { FitChip, LeadDrawer } from '../components/LeadDrawer';
import { EmptyState, LoadError, Skeleton, StaleNotice } from '../components/feedback';
import { IconBuilding } from '../components/icons';
import { Chip, PageHeader } from '../components/ui';
import {
  getCalls,
  getDrafts,
  getIntegrations,
  getLeads,
  getPipelineRuns,
  getReplies,
  getTasks,
  getWhatsAppMessages,
} from '../lib/api';
import { fmtNumber, greeting, timeAgo } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import { leadFetchBlock, leadFetchFixSection, useWorkspaceStatus } from '../lib/status';
import type { Lead } from '../lib/types';

/** HOME — Executive Command Dashboard with KPIs, visual charts, connected stack & live queues. */
export function HomePage() {
  const status = useWorkspaceStatus();
  const leads = useAsync(getLeads, [status.cycleVersion], { keepStale: true });
  const drafts = useAsync(getDrafts, [status.cycleVersion], { keepStale: true });
  const replies = useAsync(getReplies, [status.cycleVersion], { keepStale: true });
  const tasks = useAsync(() => getTasks('open'), [status.cycleVersion], { keepStale: true });
  const calls = useAsync(getCalls, [status.cycleVersion], { keepStale: true });
  const waMsgs = useAsync(() => getWhatsAppMessages(), [status.cycleVersion], { keepStale: true });
  const runs = useAsync(getPipelineRuns, [status.cycleVersion], { keepStale: true });
  const integrations = useAsync(getIntegrations, [status.cycleVersion], { keepStale: true });
  const [openLead, setOpenLead] = useState<Lead | null>(null);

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

  const topLeads = useMemo(
    () => [...leadList].sort((a, b) => b.score - a.score).slice(0, 5),
    [leadList],
  );

  const chartRuns = useMemo(() => [...runList].slice(0, 6).reverse(), [runList]);
  const maxBar = useMemo(
    () => Math.max(1, ...chartRuns.map((r) => Math.max(r.leadsCreated ?? 0, r.potentialsCreated ?? 0, r.draftsCreated ?? 0))),
    [chartRuns],
  );

  const channelStats = useMemo(() => {
    const emailCount = draftList.length + replyList.length;
    const waCount = waList.length;
    const callCount = callList.length;
    const liCount = openTasks.filter((t) => t.channel === 'linkedin').length + leadList.filter((l) => !!l.linkedinUrl).length;
    const total = Math.max(1, emailCount + waCount + callCount + liCount);
    return [
      { key: 'email', label: 'Email Outreach & Replies', count: emailCount, pct: Math.round((emailCount / total) * 100), page: 'approvals' as const },
      { key: 'linkedin', label: 'LinkedIn Contacts & Tasks', count: liCount, pct: Math.round((liCount / total) * 100), page: 'integrations' as const },
      { key: 'whatsapp', label: 'WhatsApp (OpenWA)', count: waCount, pct: Math.round((waCount / total) * 100), page: 'whatsapp' as const },
      { key: 'calls', label: 'Voice Calls (Asterisk + FreePBX)', count: callCount, pct: Math.round((callCount / total) * 100), page: 'calls' as const },
    ];
  }, [draftList.length, replyList.length, waList.length, callList.length, openTasks, leadList]);

  const { pipeline } = useWorkspaceStatus();
  const summary = useAutopilotSummary();
  const block = leadFetchBlock(pipeline);
  const lastRun = pipeline?.lastRun;

  return (
    <div className="page dash-page">
      <PageHeader
        title={greeting()}
        subtitle={
          block
            ? block.message
            : lastRun?.at
              ? `${summary.label} · Last sweep ${timeAgo(lastRun.at)}`
              : summary.detail || summary.label
        }
        actions={
          <div className="dash-quick-actions">
            {block && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigate('settings', leadFetchFixSection(block))}
              >
                Finish setup →
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => navigate('calls')}>
              Dialer
            </button>
            <button type="button" className="btn btn-sm" onClick={() => navigate('whatsapp')}>
              WhatsApp
            </button>
            <CycleButton />
          </div>
        }
      />

      {/* 1. Executive KPI Cards */}
      <section className="dash-kpi-grid" aria-label="Workspace KPIs">
        <button type="button" className="dash-kpi-card" onClick={() => navigate('leads')}>
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Companies Found</span>
            <Chip tone="accent">{fmtNumber(goodFits)} high-fit</Chip>
          </div>
          <div className="dash-kpi-val">{leads.data ? fmtNumber(leadList.length) : '—'}</div>
          <span className="dash-kpi-foot">Click to open Leads &amp; Deals board →</span>
        </button>

        <button
          type="button"
          className={`dash-kpi-card${waiting > 0 ? ' is-accent' : ''}`}
          onClick={() => navigate('approvals')}
        >
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Waiting for Approval</span>
            <Chip tone={waiting > 0 ? 'warn' : 'success'}>
              {waiting > 0 ? 'Action needed' : 'Clear'}
            </Chip>
          </div>
          <div className="dash-kpi-val">{status.outreach ? fmtNumber(waiting) : '—'}</div>
          <span className="dash-kpi-foot">{fmtNumber(sentEmails)} emails sent · review queue →</span>
        </button>

        <button type="button" className="dash-kpi-card" onClick={() => navigate('replies')}>
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Customer Replies</span>
            <Chip tone="success">{fmtNumber(meetings)} meetings</Chip>
          </div>
          <div className="dash-kpi-val">{replies.data ? fmtNumber(replyList.length) : '—'}</div>
          <span className="dash-kpi-foot">Open Replies &amp; Unified Inbox →</span>
        </button>

        <button type="button" className="dash-kpi-card" onClick={() => navigate('tasks')}>
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Calls, WhatsApp &amp; Tasks</span>
            <Chip tone={summary.tone === 'success' ? 'success' : 'neutral'}>
              {summary.label}
            </Chip>
          </div>
          <div className="dash-kpi-val">
            {fmtNumber(openTasks.length + callList.length + waList.length)}
          </div>
          <span className="dash-kpi-foot">
            {fmtNumber(openTasks.length)} open tasks · {fmtNumber(callList.length)} calls · {fmtNumber(waList.length)} WA
          </span>
        </button>
      </section>

      {/* 2. Visual Analytics & Connected Stack */}
      <section className="dash-charts-grid">
        <div className="panel dash-card">
          <div className="panel-head">
            <div>
              <h2 className="section-title">Pipeline Discovery &amp; Conversion Trend</h2>
              <small className="muted">Leads found, deals qualified, and replies per recent sweep</small>
            </div>
            <button type="button" className="link-btn" onClick={() => navigate('activity')}>
              Full Activity →
            </button>
          </div>

          {chartRuns.length === 0 ? (
            <EmptyState title="No runs yet">Run a search sweep to populate pipeline analytics.</EmptyState>
          ) : (
            <>
              <div className="dash-bars" role="img" aria-label="Pipeline run activity chart">
                {chartRuns.map((r, i) => {
                  const lPct = Math.max(8, Math.round(((r.leadsCreated ?? 0) / maxBar) * 100));
                  const pPct = Math.max(8, Math.round(((r.potentialsCreated ?? 0) / maxBar) * 100));
                  const rPct = Math.max(8, Math.round(((r.draftsCreated ?? 0) / maxBar) * 100));
                  return (
                    <div key={String(r.id ?? i)} className="dash-bar-col">
                      <div className="dash-bar-group">
                        <div
                          className="dash-bar dash-bar-leads"
                          style={{ height: `${lPct}%` }}
                          title={`Leads: ${r.leadsCreated ?? 0}`}
                        />
                        <div
                          className="dash-bar dash-bar-deals"
                          style={{ height: `${pPct}%` }}
                          title={`Deals: ${r.potentialsCreated ?? 0}`}
                        />
                        <div
                          className="dash-bar dash-bar-replies"
                          style={{ height: `${rPct}%` }}
                          title={`Drafts: ${r.draftsCreated ?? 0}`}
                        />
                      </div>
                      <span className="dash-bar-label">Run #{i + 1}</span>
                    </div>
                  );
                })}
              </div>
              <div className="dash-legend">
                <span><i className="dash-dot dash-dot-leads" /> Leads</span>
                <span><i className="dash-dot dash-dot-deals" /> Deals</span>
                <span><i className="dash-dot dash-dot-replies" /> Drafts</span>
              </div>
            </>
          )}
        </div>

        <div className="panel dash-card">
          <div className="panel-head">
            <div>
              <h2 className="section-title">Channel Mix &amp; Connected Stack</h2>
              <small className="muted">Activity distribution across outreach channels &amp; CRM tools</small>
            </div>
            <button type="button" className="link-btn" onClick={() => navigate('integrations')}>
              Integrations →
            </button>
          </div>

          <div className="dash-channel-list">
            {channelStats.map((ch) => (
              <button
                key={ch.key}
                type="button"
                className="dash-channel-row"
                onClick={() => navigate(ch.page)}
              >
                <div className="dash-channel-meta">
                  <strong>{ch.label}</strong>
                  <span>{fmtNumber(ch.count)} ({ch.pct}%)</span>
                </div>
                <div className="dash-progress-track">
                  <div className="dash-progress-fill" style={{ width: `${Math.max(4, ch.pct)}%` }} />
                </div>
              </button>
            ))}
          </div>

          <div className="dash-stack-chips">
            {connList.length > 0 ? (
              connList.slice(0, 5).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="dash-stack-pill"
                  onClick={() => navigate(c.provider === 'asterisk_freepbx' ? 'calls' : 'integrations')}
                >
                  <span className={`dot ${c.enabled ? 'dot-success' : 'dot-gray'}`} />
                  {c.providerLabel || c.name || c.provider}
                </button>
              ))
            ) : (
              <button type="button" className="btn btn-sm" onClick={() => navigate('integrations')}>
                Connect Twenty CRM, Asterisk/FreePBX &amp; LinkedIn →
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 3. Actionable Work Queues */}
      <section className="dash-work-grid">
        <div className="panel dash-card">
          <div className="panel-head">
            <h2 className="section-title">Waiting for Your Approval</h2>
            <button type="button" className="link-btn" onClick={() => navigate('approvals')}>
              Open Approvals →
            </button>
          </div>
          <ApprovalQueue limit={3} />
        </div>

        <div className="panel dash-card">
          <div className="panel-head">
            <h2 className="section-title">Top High-Fit Companies</h2>
            <button type="button" className="link-btn" onClick={() => navigate('leads')}>
              All Leads →
            </button>
          </div>
          {leads.error && leads.data && <StaleNotice onRetry={() => void leads.reload()} />}
          {leads.loading && !leads.data ? (
            <Skeleton rows={5} height={42} />
          ) : leads.error && !leads.data ? (
            <LoadError message={leads.error} onRetry={() => void leads.reload()} />
          ) : topLeads.length === 0 ? (
            <EmptyState title="No companies yet" action={<CycleButton size="sm" />}>
              Start a search sweep to discover matching customers.
            </EmptyState>
          ) : (
            <ul className="mini-leads">
              {topLeads.map((l) => (
                <li key={String(l.id)}>
                  <button type="button" className="mini-lead" onClick={() => setOpenLead(l)}>
                    <span className="mini-lead-ic"><IconBuilding size={15} /></span>
                    <span className="mini-lead-main">
                      <span className="mini-lead-name">{l.company}</span>
                      <span className="mini-lead-sub">
                        {l.industry || l.website || '—'}
                        {l.country ? ` · ${l.country}` : ''}
                      </span>
                    </span>
                    <FitChip lead={l} showScore />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 4. Open Tasks & Recent Calls */}
      <section className="dash-work-grid">
        <div className="panel dash-card">
          <div className="panel-head">
            <h2 className="section-title">Open Follow-Up Tasks ({fmtNumber(openTasks.length)})</h2>
            <button type="button" className="link-btn" onClick={() => navigate('tasks')}>
              Manage Tasks →
            </button>
          </div>
          {openTasks.length === 0 ? (
            <EmptyState title="All caught up">No open tasks right now.</EmptyState>
          ) : (
            <div className="crm-list-stack">
              {openTasks.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="dash-row-item"
                  onClick={() => navigate('tasks')}
                >
                  <div>
                    <strong>{t.title || t.company}</strong>
                    <small className="muted">{t.company} · {t.channel}</small>
                  </div>
                  <Chip tone={t.priority === 'high' ? 'warn' : 'neutral'}>{t.priority}</Chip>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="panel dash-card">
          <div className="panel-head">
            <h2 className="section-title">Recent Voice Calls ({fmtNumber(callList.length)})</h2>
            <button type="button" className="link-btn" onClick={() => navigate('calls')}>
              Open Dialer →
            </button>
          </div>
          {callList.length === 0 ? (
            <EmptyState title="No calls yet">Place or log a call in Reach Out → Calls.</EmptyState>
          ) : (
            <div className="crm-list-stack">
              {callList.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="dash-row-item"
                  onClick={() => navigate('calls')}
                >
                  <div>
                    <strong>{c.company || c.toNumber}</strong>
                    <small className="muted">
                      {c.providerLabel || c.provider} · {c.disposition || c.status}
                    </small>
                  </div>
                  <Chip
                    tone={
                      c.status === 'completed'
                        ? 'success'
                        : c.status === 'blocked_compliance' || c.status === 'failed'
                          ? 'warn'
                          : 'accent'
                    }
                  >
                    {c.status === 'completed' ? `${fmtNumber(c.durationSec)}s` : c.status}
                  </Chip>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {openLead && <LeadDrawer lead={openLead} onClose={() => setOpenLead(null)} />}
    </div>
  );
}
