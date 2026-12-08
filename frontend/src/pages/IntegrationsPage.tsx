import { useEffect, useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader, Toggle } from '../components/ui';
import { navigate } from '../lib/router';
import {
  createIntegration,
  deleteIntegration,
  downloadLeadsCsv,
  getIntegrations,
  getLeads,
  importLeadsCsv,
  queueLinkedInTaskForLead,
  syncIntegration,
  testIntegration,
  updateIntegration,
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import type { IntegrationConnection, IntegrationProvider } from '../lib/types';

type HubTab = 'linkedin' | 'calendars' | 'webhooks' | 'crms' | 'sheets' | 'calls';

const PROVIDER_META: Record<
  IntegrationProvider,
  { label: string; group: HubTab; urlLabel: string; urlPlaceholder: string; needsKey: boolean }
> = {
  linkedin: {
    label: 'LinkedIn Lead Sync & Workflow',
    group: 'linkedin',
    urlLabel: 'Company LinkedIn page (optional)',
    urlPlaceholder: 'https://www.linkedin.com/company/your-company',
    needsKey: false,
  },
  calendly: {
    label: 'Calendly',
    group: 'calendars',
    urlLabel: 'Your booking link (for email/WhatsApp insertion)',
    urlPlaceholder: 'https://calendly.com/your-name/15min',
    needsKey: false,
  },
  calcom: {
    label: 'Cal.com',
    group: 'calendars',
    urlLabel: 'Your Cal.com booking link',
    urlPlaceholder: 'https://cal.com/your-name/intro',
    needsKey: false,
  },
  google_calendar: {
    label: 'Google Calendar',
    group: 'calendars',
    urlLabel: 'Appointment schedule link',
    urlPlaceholder: 'https://calendar.app.google/...',
    needsKey: false,
  },
  slack: {
    label: 'Slack Incoming Webhook',
    group: 'webhooks',
    urlLabel: 'Slack webhook URL',
    urlPlaceholder: 'https://hooks.slack.com/services/...',
    needsKey: false,
  },
  teams: {
    label: 'Microsoft Teams Webhook',
    group: 'webhooks',
    urlLabel: 'Teams incoming webhook URL',
    urlPlaceholder: 'https://outlook.office.com/webhook/...',
    needsKey: false,
  },
  activepieces: {
    label: 'Activepieces Flow Webhook (Recommended)',
    group: 'webhooks',
    urlLabel: 'Activepieces webhook trigger URL',
    urlPlaceholder: 'https://cloud.activepieces.com/api/v1/webhooks/...',
    needsKey: false,
  },
  n8n: {
    label: 'n8n Workflow Webhook',
    group: 'webhooks',
    urlLabel: 'n8n webhook trigger URL',
    urlPlaceholder: 'https://n8n.yourdomain.com/webhook/...',
    needsKey: true,
  },
  zapier: {
    label: 'Zapier Catch Hook',
    group: 'webhooks',
    urlLabel: 'Zapier webhook URL',
    urlPlaceholder: 'https://hooks.zapier.com/hooks/catch/...',
    needsKey: false,
  },
  webhook: {
    label: 'Custom Signed Webhook',
    group: 'webhooks',
    urlLabel: 'HTTPS endpoint URL',
    urlPlaceholder: 'https://api.yourdomain.com/warmpulse-events',
    needsKey: true,
  },
  twenty_crm: {
    label: 'Twenty CRM (Recommended · GraphQL/REST)',
    group: 'crms',
    urlLabel: 'Twenty base URL (leave blank for https://api.twenty.com or enter self-hosted URL)',
    urlPlaceholder: 'https://crm.yourdomain.com',
    needsKey: true,
  },
  zoho_crm: {
    label: 'Zoho CRM',
    group: 'crms',
    urlLabel: 'Zoho Flow / CRM webhook endpoint',
    urlPlaceholder: 'https://flow.zoho.in/...',
    needsKey: true,
  },
  hubspot: {
    label: 'HubSpot CRM',
    group: 'crms',
    urlLabel: 'Optional custom webhook URL (leave blank for HubSpot Private App token)',
    urlPlaceholder: 'https://api.hubapi.com/...',
    needsKey: true,
  },
  pipedrive: {
    label: 'Pipedrive CRM',
    group: 'crms',
    urlLabel: 'Optional webhook URL (leave blank to use Pipedrive API token)',
    urlPlaceholder: '',
    needsKey: true,
  },
  google_sheets: {
    label: 'Google Sheets Live Sync',
    group: 'sheets',
    urlLabel: 'Google Sheet share/CSV link',
    urlPlaceholder: 'https://docs.google.com/spreadsheets/d/.../edit',
    needsKey: false,
  },
  asterisk_freepbx: {
    label: 'Asterisk 22 + FreePBX 17 (AMI/ARI)',
    group: 'calls',
    urlLabel: 'Asterisk ARI URL (e.g. https://pbx.yourdomain.com:8089)',
    urlPlaceholder: 'https://pbx.yourdomain.com:8089',
    needsKey: true,
  },
  exotel: {
    label: 'Exotel (India PSTN)',
    group: 'calls',
    urlLabel: 'Exotel / Voice bridge webhook URL',
    urlPlaceholder: 'https://api.exotel.com/v1/Accounts/...',
    needsKey: true,
  },
  vobiz: {
    label: 'Vobiz (India SIP/PSTN)',
    group: 'calls',
    urlLabel: 'Vobiz call bridge URL',
    urlPlaceholder: 'https://api.vobiz.in/...',
    needsKey: true,
  },
  telnyx: {
    label: 'Telnyx SIP (Global)',
    group: 'calls',
    urlLabel: 'Telnyx Call Control / bridge URL',
    urlPlaceholder: 'https://api.telnyx.com/v2/calls',
    needsKey: true,
  },
  plivo: {
    label: 'Plivo SIP (Global)',
    group: 'calls',
    urlLabel: 'Plivo Voice / bridge URL',
    urlPlaceholder: 'https://api.plivo.com/v1/Account/...',
    needsKey: true,
  },
};

const VALID_HUB_TABS = new Set<HubTab>(['linkedin', 'calendars', 'webhooks', 'crms', 'sheets', 'calls']);
const DEFAULT_PROVIDER_FOR_TAB: Record<HubTab, IntegrationProvider> = {
  linkedin: 'linkedin',
  calendars: 'calendly',
  webhooks: 'activepieces',
  crms: 'twenty_crm',
  sheets: 'google_sheets',
  calls: 'asterisk_freepbx',
};

export function IntegrationsPage({ sub = '' }: { sub?: string }) {
  const initialTab: HubTab = VALID_HUB_TABS.has(sub as HubTab) ? (sub as HubTab) : 'linkedin';
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [version, setVersion] = useState(0);

  const [provider, setProvider] = useState<IntegrationProvider>(DEFAULT_PROVIDER_FOR_TAB[initialTab]);

  useEffect(() => {
    const next: HubTab = VALID_HUB_TABS.has(sub as HubTab) ? (sub as HubTab) : 'linkedin';
    setTab(next);
    setProvider(DEFAULT_PROVIDER_FOR_TAB[next]);
  }, [sub]);
  const [connName, setConnName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  // LinkedIn quick launcher state
  const [liLeadId, setLiLeadId] = useState('');
  const [liProfileUrl, setLiProfileUrl] = useState('');
  const [liNote, setLiNote] = useState(
    'Hi, came across {{company}} and shared a few tailored ideas via email—happy to connect here.',
  );

  // CSV paste/upload state
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  const integrations = useAsync(() => getIntegrations(), [version]);
  const leads = useAsync(() => getLeads(), [version]);

  const switchTab = (next: HubTab) => {
    setTab(next);
    setProvider(DEFAULT_PROVIDER_FOR_TAB[next]);
    setConnName('');
    setTargetUrl('');
    setApiKey('');
    navigate('integrations', next);
  };

  const handleAddConnection = async () => {
    const meta = PROVIDER_META[provider];
    if (!targetUrl.trim() && !apiKey.trim() && meta.group !== 'calendars' && meta.group !== 'linkedin') {
      toast.error('Provide a URL or API token first.');
      return;
    }
    const res = await createIntegration({
      provider,
      name: connName.trim() || meta.label,
      enabled: true,
      targetUrl: targetUrl.trim(),
      apiKey: apiKey.trim(),
      events: [],
      config: {},
    });
    if (!res.ok) return toast.error(res.error);
    toast.success(`${meta.label} connected.`);
    setConnName('');
    setTargetUrl('');
    setApiKey('');
    setVersion((v) => v + 1);
  };

  const handleToggle = async (c: IntegrationConnection, enabled: boolean) => {
    const res = await updateIntegration(c.id, { enabled });
    if (!res.ok) return toast.error(res.error);
    setVersion((v) => v + 1);
  };

  const handleTest = async (c: IntegrationConnection) => {
    setBusyId(c.id);
    const res = await testIntegration(c.id);
    setBusyId(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(res.data.detail);
    setVersion((v) => v + 1);
  };

  const handleSync = async (c: IntegrationConnection) => {
    setBusyId(c.id);
    const res = await syncIntegration(c.id);
    setBusyId(null);
    if (!res.ok) return toast.error(res.error);
    if (res.data.created !== undefined) {
      toast.success(`Imported ${fmtNumber(res.data.created)} new leads (${fmtNumber(res.data.skipped ?? 0)} skipped).`);
    } else {
      toast.success(`Pushed ${fmtNumber(res.data.pushed ?? 0)} qualified leads to ${c.providerLabel || c.provider}.`);
    }
    setVersion((v) => v + 1);
  };

  const handleQueueLinkedIn = async () => {
    if (!liLeadId) return toast.error('Select a lead first.');
    const res = await queueLinkedInTaskForLead(Number(liLeadId), {
      linkedinUrl: liProfileUrl.trim() || undefined,
      note: liNote.trim(),
      priority: 'high',
    });
    if (!res.ok) return toast.error(res.error);
    toast.success('LinkedIn task created! Opening LinkedIn profile/search…');
    if (res.data.url) window.open(res.data.url, '_blank', 'noopener,noreferrer');
    setLiProfileUrl('');
    setVersion((v) => v + 1);
  };

  const handleCsvFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleCsvImport = async () => {
    if (!csvText.trim()) return toast.error('Upload a CSV file or paste CSV rows first.');
    setImporting(true);
    const res = await importLeadsCsv(csvText);
    setImporting(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Imported ${fmtNumber(res.data.created)} leads (${fmtNumber(res.data.skipped)} duplicates skipped).`);
    setCsvText('');
    setVersion((v) => v + 1);
  };

  const filteredConnections = (integrations.data ?? []).filter(
    (c) => PROVIDER_META[c.provider]?.group === tab,
  );
  const providersInTab = (Object.keys(PROVIDER_META) as IntegrationProvider[]).filter(
    (k) => PROVIDER_META[k].group === tab,
  );
  const meta = PROVIDER_META[provider];

  return (
    <div className="page">
      <PageHeader
        title="LinkedIn & Business Integrations"
        subtitle="Connect Twenty CRM, LinkedIn Lead Sync API, Activepieces / n8n / Slack / Teams, Calendars, Asterisk/FreePBX Calling, and Google Sheets / CSV."
      />

      <nav className="subtabs" aria-label="Integration categories">
        {(
          [
            ['linkedin', 'LinkedIn & Lead Sync'],
            ['crms', 'CRM Sync (Twenty / HubSpot / Zoho)'],
            ['webhooks', 'Activepieces, n8n & Slack'],
            ['calendars', 'Calendars & Meetings'],
            ['calls', 'Calling (Asterisk + FreePBX)'],
            ['sheets', 'Google Sheets & CSV'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`subtab${tab === key ? ' active' : ''}`}
            onClick={() => switchTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === 'linkedin' && (
        <div className="crm-split-grid">
          <section className="panel">
            <h3 style={{ marginTop: 0 }}>LinkedIn 1-Click Outreach Launcher</h3>
            <p className="panel-note">
              Save a decision-maker or company LinkedIn URL onto any lead, generate a personalized ≤300-character note, queue it into <strong>Tasks</strong>, and open LinkedIn safely in your browser.
            </p>
            <Field label="Select lead">
              <select
                value={liLeadId}
                onChange={(e) => {
                  setLiLeadId(e.target.value);
                  const found = (leads.data ?? []).find((l) => String(l.id) === e.target.value);
                  setLiProfileUrl(found?.linkedinUrl || '');
                }}
              >
                <option value="">Choose a lead…</option>
                {(leads.data ?? []).slice(0, 120).map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {l.company} {l.linkedinUrl ? '· LinkedIn saved' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="LinkedIn profile or company URL (optional — blank searches LinkedIn people)">
              <input
                type="url"
                placeholder="https://www.linkedin.com/in/decision-maker"
                value={liProfileUrl}
                onChange={(e) => setLiProfileUrl(e.target.value)}
              />
            </Field>
            <Field label={`Connection note (${fmtNumber(liNote.length)}/300 chars)`}>
              <textarea
                rows={3}
                maxLength={300}
                value={liNote}
                onChange={(e) => setLiNote(e.target.value)}
              />
            </Field>
            <button type="button" className="btn btn-primary" onClick={() => void handleQueueLinkedIn()}>
              Queue task & open LinkedIn
            </button>
          </section>

          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Compliant LinkedIn + CRM Pipeline</h3>
            <ul className="clean-bullets">
              <li><strong>Official Lead Sync API only:</strong> Connect LinkedIn Ads &amp; Lead Gen Forms via a fast (&lt;3s) HTTPS webhook below (60-day token refresh, Account Admin / Campaign Manager role).</li>
              <li><strong>No scrapers or extensions:</strong> Automated invites/DMs and browser scrapers breach Section 8.2 and risk account bans. Use the manual 1-click launcher (~10–25 invites/day) instead.</li>
              <li><strong>Privacy &amp; Compliance built-in:</strong> Every lead logs <code>source</code>, <code>legal_basis</code>, <code>jurisdiction</code> (DPDP / GDPR / PECR / CA), <code>do_not_contact</code>, and an 18-month cold prospect retention window, synced to <strong>Twenty CRM</strong>.</li>
            </ul>
          </section>
        </div>
      )}

      {tab === 'sheets' && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="crm-toolbar-row">
            <div>
              <h3 style={{ margin: 0 }}>Instant CSV Import & Export</h3>
              <small className="muted">
                Columns recognized: <code>company, website, email, phone, industry, country, state, linkedin_url, description</code>
              </small>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => void downloadLeadsCsv()}
            >
              Export all leads (.csv)
            </button>
          </div>

          <div className="crm-card-row" style={{ margin: '12px 0' }}>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleCsvFile(e.target.files?.[0])}
            />
          </div>
          <Field label="Or paste CSV rows directly">
            <textarea
              rows={4}
              placeholder={'company,website,email,phone,industry,country\nAcme Solar,acmesolar.in,hello@acmesolar.in,+919876543210,Solar,India'}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
          </Field>
          <button
            type="button"
            className="btn btn-primary"
            disabled={importing}
            onClick={() => void handleCsvImport()}
          >
            {importing ? 'Importing…' : 'Import CSV leads'}
          </button>
        </section>
      )}

      <div className="crm-split-grid" style={tab === 'linkedin' ? { marginTop: 16 } : undefined}>
          <section className="panel">
            <h3 style={{ marginTop: 0 }}>
              {tab === 'linkedin' ? 'Connect LinkedIn Lead Sync API Webhook' : 'Add connection'}
            </h3>
            <Field label="Platform / software">
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as IntegrationProvider)}
              >
                {providersInTab.map((p) => (
                  <option key={p} value={p}>
                    {PROVIDER_META[p].label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Label (optional)">
              <input
                type="text"
                placeholder={meta.label}
                value={connName}
                onChange={(e) => setConnName(e.target.value)}
              />
            </Field>
            <Field label={meta.urlLabel}>
              <input
                type="url"
                placeholder={meta.urlPlaceholder}
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
              />
            </Field>
            {meta.needsKey && (
              <Field label="API token / signing secret">
                <input
                  type="password"
                  placeholder="Paste API key or HMAC webhook secret"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
              </Field>
            )}
            <button type="button" className="btn btn-primary" onClick={() => void handleAddConnection()}>
              Save integration
            </button>
          </section>

          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Connected in this category ({fmtNumber(filteredConnections.length)})</h3>
            {integrations.loading && !integrations.data ? (
              <Skeleton rows={3} height={60} />
            ) : integrations.error ? (
              <LoadError message={integrations.error} onRetry={integrations.reload} />
            ) : !filteredConnections.length ? (
              <EmptyState title="Nothing connected yet">
                Add a connection on the left to start syncing events, meetings, or CRM records.
              </EmptyState>
            ) : (
              <div className="crm-list-stack">
                {filteredConnections.map((c) => {
                  const webhookPath =
                    c.provider === 'linkedin'
                      ? `/api/webhooks/linkedin/${c.webhookToken}/`
                      : ['asterisk_freepbx', 'exotel', 'vobiz', 'telnyx', 'plivo'].includes(c.provider)
                        ? `/api/webhooks/calls/${c.webhookToken}/`
                        : `/api/webhooks/calendar/${c.webhookToken}/`;
                  const webhookUrl = c.webhookToken
                    ? `${window.location.origin}${webhookPath}`
                    : '';
                  return (
                    <article key={c.id} className="task-card">
                      <div className="crm-card-row">
                        <strong>{c.name || c.providerLabel || c.provider}</strong>
                        <Chip tone={c.enabled ? 'success' : 'neutral'}>
                          {c.enabled ? 'Active' : 'Paused'}
                        </Chip>
                        {c.apiKeyMasked && <small className="muted">Key: {c.apiKeyMasked}</small>}
                        <div style={{ marginLeft: 'auto' }}>
                          <Toggle
                            checked={c.enabled}
                            onChange={(next) => void handleToggle(c, next)}
                            label={`Enable ${c.name}`}
                          />
                        </div>
                      </div>
                      {c.targetUrl && <small className="muted">{c.targetUrl}</small>}
                      {webhookUrl && (
                        <div className="crm-webhook-copy">
                          <code>{webhookUrl}</code>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(webhookUrl);
                              toast.success('Copied incoming booking webhook URL.');
                            }}
                          >
                            Copy webhook
                          </button>
                        </div>
                      )}
                      {c.lastSyncedAt && (
                        <small className="muted">Last synced: {fmtDateTime(c.lastSyncedAt)}</small>
                      )}
                      {c.lastError && <small className="danger-text">Error: {c.lastError}</small>}

                      <div className="task-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyId === c.id}
                          onClick={() => void handleTest(c)}
                        >
                          {busyId === c.id ? 'Working…' : 'Test'}
                        </button>
                        {(tab === 'crms' || tab === 'sheets') && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === c.id}
                            onClick={() => void handleSync(c)}
                          >
                            {tab === 'sheets' ? 'Sync sheet now' : 'Push high-fit leads'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={async () => {
                            const r = await deleteIntegration(c.id);
                            if (!r.ok) return toast.error(r.error);
                            setVersion((v) => v + 1);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
    </div>
  );
}
