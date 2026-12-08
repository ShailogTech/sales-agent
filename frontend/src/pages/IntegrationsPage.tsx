import { useEffect, useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader, Toggle } from '../components/ui';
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
import { navigate } from '../lib/router';
import type { IntegrationConnection, IntegrationProvider } from '../lib/types';

type HubTab = 'linkedin' | 'apps' | 'sheets';

interface AppCatalogEntry {
  provider: IntegrationProvider;
  name: string;
  tagline: string;
  badge?: string;
  category: 'crm' | 'automation' | 'calendar';
  urlLabel?: string;
  urlPlaceholder?: string;
  keyLabel?: string;
  keyPlaceholder?: string;
  help: string;
}

const APP_CATALOG: AppCatalogEntry[] = [
  {
    provider: 'twenty_crm',
    name: 'Twenty CRM',
    tagline: 'Sync high-fit companies and contacts automatically',
    badge: 'Recommended',
    category: 'crm',
    urlLabel: 'Twenty workspace URL (leave blank for Twenty Cloud)',
    urlPlaceholder: 'https://api.twenty.com',
    keyLabel: 'Twenty API key',
    keyPlaceholder: 'Paste your Twenty API key',
    help: 'Find your API key in Twenty → Settings → Developers → API Keys.',
  },
  {
    provider: 'hubspot',
    name: 'HubSpot',
    tagline: 'Push qualified leads straight to HubSpot CRM',
    category: 'crm',
    keyLabel: 'HubSpot Private App token',
    keyPlaceholder: 'pat-na1-...',
    urlLabel: 'Custom webhook URL (optional)',
    urlPlaceholder: 'Leave blank to use HubSpot API directly',
    help: 'Create a Private App token in HubSpot with CRM Contacts write access.',
  },
  {
    provider: 'zoho_crm',
    name: 'Zoho CRM',
    tagline: 'Send leads to Zoho CRM or Zoho Flow',
    category: 'crm',
    urlLabel: 'Zoho Flow webhook URL',
    urlPlaceholder: 'https://flow.zoho.in/...',
    keyLabel: 'Secret key (optional)',
    keyPlaceholder: 'Optional signing secret',
    help: 'Paste a Zoho Flow webhook trigger URL to receive new qualified leads.',
  },
  {
    provider: 'pipedrive',
    name: 'Pipedrive',
    tagline: 'Create organizations & people in Pipedrive',
    category: 'crm',
    keyLabel: 'Pipedrive personal API token',
    keyPlaceholder: 'Paste your Pipedrive API token',
    help: 'Found in Pipedrive → Personal preferences → API.',
  },
  {
    provider: 'slack',
    name: 'Slack',
    tagline: 'Instant channel alerts when leads reply or book',
    category: 'automation',
    urlLabel: 'Slack Incoming Webhook URL',
    urlPlaceholder: 'https://hooks.slack.com/services/...',
    help: 'Create an Incoming Webhook in Slack and paste the link here.',
  },
  {
    provider: 'teams',
    name: 'Microsoft Teams',
    tagline: 'Post reply and lead alerts into a Teams channel',
    category: 'automation',
    urlLabel: 'Teams Incoming Webhook URL',
    urlPlaceholder: 'https://outlook.office.com/webhook/...',
    help: 'Add an Incoming Webhook connector to your Teams channel and paste the URL.',
  },
  {
    provider: 'activepieces',
    name: 'Activepieces',
    tagline: 'Trigger multi-step workflows on new leads & replies',
    badge: 'No-code',
    category: 'automation',
    urlLabel: 'Activepieces catch webhook URL',
    urlPlaceholder: 'https://cloud.activepieces.com/api/v1/webhooks/...',
    help: 'Start an Activepieces flow with a Catch Webhook trigger and paste its URL.',
  },
  {
    provider: 'zapier',
    name: 'Zapier',
    tagline: 'Connect WarmPulse events to 6,000+ apps',
    category: 'automation',
    urlLabel: 'Zapier Catch Hook URL',
    urlPlaceholder: 'https://hooks.zapier.com/hooks/catch/...',
    help: 'Choose Webhooks by Zapier → Catch Hook and paste the generated URL.',
  },
  {
    provider: 'n8n',
    name: 'n8n',
    tagline: 'Send signed events to your n8n workflow',
    category: 'automation',
    urlLabel: 'n8n Webhook node URL',
    urlPlaceholder: 'https://n8n.yourdomain.com/webhook/...',
    keyLabel: 'Signing secret (optional)',
    keyPlaceholder: 'Optional HMAC secret',
    help: 'Add a Webhook trigger node in n8n (POST) and paste its Production URL.',
  },
  {
    provider: 'calendly',
    name: 'Calendly',
    tagline: 'Insert your booking link & track booked meetings',
    category: 'calendar',
    urlLabel: 'Your Calendly booking page link',
    urlPlaceholder: 'https://calendly.com/your-name/20min',
    help: 'Save your booking link; WarmPulse also gives you a webhook to auto-mark booked leads.',
  },
  {
    provider: 'calcom',
    name: 'Cal.com',
    tagline: 'Open-source scheduling link & booking sync',
    category: 'calendar',
    urlLabel: 'Your Cal.com booking link',
    urlPlaceholder: 'https://cal.com/your-name/intro',
    help: 'Paste your Cal.com scheduling URL to track meetings automatically.',
  },
  {
    provider: 'google_calendar',
    name: 'Google Calendar',
    tagline: 'Share your Google appointment booking page',
    category: 'calendar',
    urlLabel: 'Appointment schedule link',
    urlPlaceholder: 'https://calendar.app.google/...',
    help: 'Paste your Google Calendar appointment booking link.',
  },
  {
    provider: 'webhook',
    name: 'Custom Webhook',
    tagline: 'Send JSON events to your own server',
    category: 'automation',
    urlLabel: 'HTTPS endpoint URL',
    urlPlaceholder: 'https://api.yourdomain.com/warmpulse',
    keyLabel: 'HMAC signing secret (optional)',
    keyPlaceholder: 'Optional secret for X-WarmPulse-Signature',
    help: 'WarmPulse POSTs JSON events signed with SHA-256 HMAC when a secret is set.',
  },
];

const LINKEDIN_PRESETS = [
  {
    label: 'Warm intro',
    text: 'Hi, came across {{company}} and shared a few tailored ideas by email — would love to connect here as well.',
  },
  {
    label: 'Email follow-up',
    text: 'Hi! Sent a quick note to the {{company}} team earlier this week. Happy to connect here if LinkedIn is easier.',
  },
  {
    label: 'Quick question',
    text: 'Hi, been following {{company}} — quick question about how you currently handle new customer inquiries. Open to connecting?',
  },
];

function mapSubToTab(sub: string): HubTab {
  if (sub === 'sheets') return 'sheets';
  if (sub === 'crms' || sub === 'webhooks' || sub === 'calendars' || sub === 'apps') return 'apps';
  return 'linkedin';
}

export function IntegrationsPage({ sub = '' }: { sub?: string }) {
  const [tab, setTab] = useState<HubTab>(() => mapSubToTab(sub));
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [enablingLiSync, setEnablingLiSync] = useState(false);

  // LinkedIn outreach state
  const [liLeadId, setLiLeadId] = useState('');
  const [liProfileUrl, setLiProfileUrl] = useState('');
  const [liNote, setLiNote] = useState(LINKEDIN_PRESETS[0].text);

  // Selected app to configure in Apps tab
  const [activeApp, setActiveApp] = useState<AppCatalogEntry | null>(() =>
    sub === 'crms' ? APP_CATALOG[0] : null,
  );
  const [connName, setConnName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [savingApp, setSavingApp] = useState(false);

  // CSV & Google Sheets state
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);
  const [sheetUrl, setSheetUrl] = useState('');
  const [savingSheet, setSavingSheet] = useState(false);

  useEffect(() => {
    setTab(mapSubToTab(sub));
    if (sub === 'crms') setActiveApp(APP_CATALOG[0]);
  }, [sub]);

  const integrations = useAsync(() => getIntegrations(), [version]);
  const leads = useAsync(() => getLeads(), [version]);

  const allConns = integrations.data ?? [];
  const linkedInConns = allConns.filter((c) => c.provider === 'linkedin');
  const sheetConns = allConns.filter((c) => c.provider === 'google_sheets');
  const appConns = allConns.filter((c) => c.provider !== 'linkedin' && c.provider !== 'google_sheets');

  const selectedLead = (leads.data ?? []).find((l) => String(l.id) === liLeadId);

  const previewNote = (raw: string) => {
    const comp = selectedLead?.company || 'your company';
    return raw.replace(/\{\{company\}\}/g, comp);
  };

  const handleQueueLinkedIn = async () => {
    if (!liLeadId) return toast.error('Pick a company from Step 1 first.');
    const finalNote = previewNote(liNote.trim());
    try {
      await navigator.clipboard.writeText(finalNote);
    } catch {
      /* clipboard optional */
    }
    const res = await queueLinkedInTaskForLead(Number(liLeadId), {
      linkedinUrl: liProfileUrl.trim() || undefined,
      note: finalNote,
      priority: 'high',
    });
    if (!res.ok) return toast.error(res.error);
    toast.success('Note copied! Opening LinkedIn — just paste your invite note.');
    if (res.data.url) window.open(res.data.url, '_blank', 'noopener,noreferrer');
    setVersion((v) => v + 1);
  };

  const handleEnableLinkedInSync = async () => {
    setEnablingLiSync(true);
    const res = await createIntegration({
      provider: 'linkedin',
      name: 'LinkedIn Lead Gen Forms',
      enabled: true,
      targetUrl: '',
      apiKey: '',
      events: [],
      config: {},
    });
    setEnablingLiSync(false);
    if (!res.ok) return toast.error(res.error);
    toast.success('LinkedIn Lead Sync turned on! Copy your webhook link below.');
    setVersion((v) => v + 1);
  };

  const handleSaveApp = async () => {
    if (!activeApp) return;
    if (!targetUrl.trim() && !apiKey.trim()) {
      toast.error(
        activeApp.keyLabel && !activeApp.urlLabel
          ? `Paste your ${activeApp.keyLabel.toLowerCase()} first.`
          : 'Enter the link or API key shown below.',
      );
      return;
    }
    setSavingApp(true);
    const res = await createIntegration({
      provider: activeApp.provider,
      name: connName.trim() || activeApp.name,
      enabled: true,
      targetUrl: targetUrl.trim(),
      apiKey: apiKey.trim(),
      events: [],
      config: {},
    });
    setSavingApp(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${activeApp.name} connected!`);
    setActiveApp(null);
    setConnName('');
    setTargetUrl('');
    setApiKey('');
    setVersion((v) => v + 1);
  };

  const handleSaveSheet = async () => {
    if (!sheetUrl.trim()) return toast.error('Paste your Google Sheet link first.');
    setSavingSheet(true);
    const res = await createIntegration({
      provider: 'google_sheets',
      name: 'Google Sheets Lead List',
      enabled: true,
      targetUrl: sheetUrl.trim(),
      apiKey: '',
      events: [],
      config: {},
    });
    setSavingSheet(false);
    if (!res.ok) return toast.error(res.error);
    toast.success('Google Sheet connected! Click "Import now" to pull rows.');
    setSheetUrl('');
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
      toast.success(`Imported ${fmtNumber(res.data.created)} new leads (${fmtNumber(res.data.skipped ?? 0)} already existed).`);
    } else {
      toast.success(`Synced ${fmtNumber(res.data.pushed ?? 0)} high-fit leads to ${c.name || c.providerLabel || c.provider}.`);
    }
    setVersion((v) => v + 1);
  };

  const handleCsvFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleCsvImport = async () => {
    if (!csvText.trim()) return toast.error('Choose a .csv file or paste rows first.');
    setImporting(true);
    const res = await importLeadsCsv(csvText);
    setImporting(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Imported ${fmtNumber(res.data.created)} leads (${fmtNumber(res.data.skipped)} duplicates skipped).`);
    setCsvText('');
    setVersion((v) => v + 1);
  };

  const switchTab = (next: HubTab) => {
    setTab(next);
    navigate('integrations', next === 'linkedin' ? '' : next);
  };

  return (
    <div className="page">
      <PageHeader
        title="LinkedIn & Connected Apps"
        subtitle="Reach out to prospects on LinkedIn in one click, sync your CRM and team tools, or import spreadsheets."
      />

      <nav className="subtabs" aria-label="LinkedIn and apps tabs">
        <button
          type="button"
          className={`subtab${tab === 'linkedin' ? ' active' : ''}`}
          onClick={() => switchTab('linkedin')}
        >
          LinkedIn Outreach
        </button>
        <button
          type="button"
          className={`subtab${tab === 'apps' ? ' active' : ''}`}
          onClick={() => switchTab('apps')}
        >
          CRM &amp; Apps ({fmtNumber(appConns.length)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'sheets' ? ' active' : ''}`}
          onClick={() => switchTab('sheets')}
        >
          CSV &amp; Google Sheets
        </button>
      </nav>

      {/* ==================== TAB 1: FRIENDLY LINKEDIN HUB ==================== */}
      {tab === 'linkedin' && (
        <div className="friendly-two-col">
          {/* Card 1: 1-Click LinkedIn Invite */}
          <section className="panel friendly-card">
            <div className="friendly-card-head">
              <div>
                <span className="friendly-step-pill">Outreach helper</span>
                <h3>Send a Personal LinkedIn Invite</h3>
                <p className="muted">
                  Pick a company, choose a friendly note, and we’ll copy it and open their LinkedIn profile for you.
                </p>
              </div>
            </div>

            <Field label="1. Choose a company from your leads">
              <select
                value={liLeadId}
                onChange={(e) => {
                  setLiLeadId(e.target.value);
                  const found = (leads.data ?? []).find((l) => String(l.id) === e.target.value);
                  setLiProfileUrl(found?.linkedinUrl || '');
                }}
              >
                <option value="">Select a company…</option>
                {(leads.data ?? []).slice(0, 120).map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {l.company} {l.linkedinUrl ? '✓ Profile saved' : ''}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="2. LinkedIn profile link (optional — leave blank to search decision-makers)">
              <input
                type="url"
                placeholder="https://www.linkedin.com/in/founder-name"
                value={liProfileUrl}
                onChange={(e) => setLiProfileUrl(e.target.value)}
              />
            </Field>

            <div className="friendly-preset-row">
              <small className="muted">Quick templates:</small>
              {LINKEDIN_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`btn btn-sm${liNote === p.text ? ' btn-primary' : ''}`}
                  onClick={() => setLiNote(p.text)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <Field label={`3. Your connection note (${fmtNumber(previewNote(liNote).length)}/300 characters)`}>
              <textarea
                rows={3}
                maxLength={300}
                value={liNote}
                onChange={(e) => setLiNote(e.target.value)}
              />
            </Field>

            {selectedLead && (
              <div className="friendly-preview-box">
                <small>Preview for {selectedLead.company}:</small>
                <p>“{previewNote(liNote)}”</p>
              </div>
            )}

            <div className="crm-card-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary" onClick={() => void handleQueueLinkedIn()}>
                Copy Note &amp; Open LinkedIn →
              </button>
            </div>
          </section>

          {/* Card 2: 1-Click LinkedIn Lead Gen Ads Auto-Import */}
          <section className="panel friendly-card">
            <div className="friendly-card-head">
              <div>
                <span className="friendly-step-pill">Inbound leads</span>
                <h3>Import Leads from LinkedIn Ads</h3>
                <p className="muted">
                  Running LinkedIn Lead Gen Forms? Turn this on in one click so every new form lead appears automatically in WarmPulse.
                </p>
              </div>
            </div>

            {integrations.loading && !integrations.data ? (
              <Skeleton rows={2} height={54} />
            ) : linkedInConns.length === 0 ? (
              <div className="friendly-empty-box">
                <p>
                  No forms connected yet. Click below to generate your personal LinkedIn Lead Sync link instantly — no API keys required.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={enablingLiSync}
                  onClick={() => void handleEnableLinkedInSync()}
                >
                  {enablingLiSync ? 'Turning on…' : 'Turn On LinkedIn Lead Sync'}
                </button>
              </div>
            ) : (
              linkedInConns.map((c) => {
                const webhookUrl = c.webhookToken
                  ? `${window.location.origin}/api/webhooks/linkedin/${c.webhookToken}/`
                  : '';
                return (
                  <div key={c.id} className="friendly-active-box">
                    <div className="crm-card-row">
                      <Chip tone={c.enabled ? 'success' : 'neutral'}>
                        {c.enabled ? 'Lead Sync Active' : 'Paused'}
                      </Chip>
                      <div style={{ marginLeft: 'auto' }}>
                        <Toggle
                          checked={c.enabled}
                          onChange={(next) => void handleToggle(c, next)}
                          label="Toggle LinkedIn Lead Sync"
                        />
                      </div>
                    </div>

                    {webhookUrl && (
                      <div className="friendly-copy-box">
                        <small className="muted">Your LinkedIn Webhook Link</small>
                        <div className="crm-webhook-copy">
                          <code>{webhookUrl}</code>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(webhookUrl);
                              toast.success('Copied LinkedIn webhook link!');
                            }}
                          >
                            Copy Link
                          </button>
                        </div>
                      </div>
                    )}

                    <ol className="friendly-steps-list">
                      <li>Open <strong>LinkedIn Campaign Manager</strong> → <strong>Lead Gen Forms</strong>.</li>
                      <li>Paste the link above into the form’s <strong>Webhook URL</strong> field.</li>
                      <li>Every person who submits your form is added to <strong>Leads</strong> automatically.</li>
                    </ol>

                    <div className="crm-card-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyId === c.id}
                        onClick={() => void handleTest(c)}
                      >
                        {busyId === c.id ? 'Checking…' : 'Verify Link'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={async () => {
                          const r = await deleteIntegration(c.id);
                          if (!r.ok) return toast.error(r.error);
                          setVersion((v) => v + 1);
                        }}
                      >
                        Turn off &amp; remove
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 2: FRIENDLY CRM & APPS DIRECTORY ==================== */}
      {tab === 'apps' && (
        <div className="friendly-stack">
          {/* Connected Apps List */}
          {appConns.length > 0 && (
            <section className="panel">
              <h3 style={{ marginTop: 0, marginBottom: 12 }}>
                Connected Apps ({fmtNumber(appConns.length)})
              </h3>
              <div className="friendly-connected-grid">
                {appConns.map((c) => {
                  const isCrm = ['twenty_crm', 'hubspot', 'zoho_crm', 'pipedrive'].includes(c.provider);
                  const isCalendar = ['calendly', 'calcom', 'google_calendar'].includes(c.provider);
                  const webhookUrl =
                    isCalendar && c.webhookToken
                      ? `${window.location.origin}/api/webhooks/calendar/${c.webhookToken}/`
                      : '';
                  return (
                    <article key={c.id} className="task-card">
                      <div className="crm-card-row">
                        <strong>{c.name || c.providerLabel || c.provider}</strong>
                        <Chip tone={c.enabled ? 'success' : 'neutral'}>
                          {c.enabled ? 'Connected' : 'Paused'}
                        </Chip>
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
                        <div className="crm-webhook-copy" style={{ marginTop: 8 }}>
                          <code>{webhookUrl}</code>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(webhookUrl);
                              toast.success('Copied calendar booking webhook link!');
                            }}
                          >
                            Copy booking webhook
                          </button>
                        </div>
                      )}
                      {c.lastSyncedAt && (
                        <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                          Last synced {fmtDateTime(c.lastSyncedAt)}
                        </small>
                      )}
                      {c.lastError && <small className="danger-text">Issue: {c.lastError}</small>}
                      <div className="task-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyId === c.id}
                          onClick={() => void handleTest(c)}
                        >
                          {busyId === c.id ? 'Testing…' : 'Test'}
                        </button>
                        {isCrm && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === c.id}
                            onClick={() => void handleSync(c)}
                          >
                            Sync top leads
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
                          Disconnect
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Focused Setup Drawer/Card when user picks an app */}
          {activeApp && (
            <section className="panel friendly-setup-focus">
              <div className="crm-toolbar-row" style={{ marginBottom: 10 }}>
                <div>
                  <h3 style={{ margin: 0 }}>Connect {activeApp.name}</h3>
                  <small className="muted">{activeApp.help}</small>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveApp(null)}>
                  Cancel
                </button>
              </div>

              <div className="settings-grid">
                {activeApp.urlLabel && (
                  <Field label={activeApp.urlLabel}>
                    <input
                      type="url"
                      placeholder={activeApp.urlPlaceholder || ''}
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                    />
                  </Field>
                )}
                {activeApp.keyLabel && (
                  <Field label={activeApp.keyLabel}>
                    <input
                      type="password"
                      placeholder={activeApp.keyPlaceholder || ''}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                  </Field>
                )}
                <Field label="Nickname (optional)">
                  <input
                    type="text"
                    placeholder={activeApp.name}
                    value={connName}
                    onChange={(e) => setConnName(e.target.value)}
                  />
                </Field>
              </div>

              <div className="crm-card-row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={savingApp}
                  onClick={() => void handleSaveApp()}
                >
                  {savingApp ? 'Connecting…' : `Connect ${activeApp.name}`}
                </button>
              </div>
            </section>
          )}

          {/* App Catalog Grid */}
          <section className="panel">
            <h3 style={{ marginTop: 0, marginBottom: 4 }}>Choose an app to connect</h3>
            <p className="muted" style={{ marginBottom: 14 }}>
              Click any tool below to connect it in seconds.
            </p>
            <div className="friendly-app-grid">
              {APP_CATALOG.map((app) => {
                const isConnected = appConns.some((c) => c.provider === app.provider && c.enabled);
                const isSelected = activeApp?.provider === app.provider;
                return (
                  <button
                    key={app.provider}
                    type="button"
                    className={`friendly-app-card${isSelected ? ' is-selected' : ''}`}
                    onClick={() => {
                      setActiveApp(app);
                      setConnName('');
                      setTargetUrl('');
                      setApiKey('');
                    }}
                  >
                    <div className="crm-card-row">
                      <strong>{app.name}</strong>
                      {isConnected ? (
                        <Chip tone="success">Connected</Chip>
                      ) : app.badge ? (
                        <Chip tone="accent">{app.badge}</Chip>
                      ) : null}
                    </div>
                    <small className="muted">{app.tagline}</small>
                    <span className="friendly-app-cta">
                      {isConnected ? 'Add another / configure →' : 'Connect →'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 3: CSV & GOOGLE SHEETS ==================== */}
      {tab === 'sheets' && (
        <div className="friendly-two-col">
          <section className="panel friendly-card">
            <div className="crm-toolbar-row" style={{ marginBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Upload or Export CSV</h3>
                <small className="muted">Bring your own lead list or download everything in one click.</small>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void downloadLeadsCsv()}>
                Download all leads (.csv)
              </button>
            </div>

            <Field label="Choose a .csv file from your computer">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleCsvFile(e.target.files?.[0])}
              />
            </Field>

            <div className="crm-toolbar-row" style={{ marginTop: 8 }}>
              <small className="muted">Or paste rows directly:</small>
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  setCsvText(
                    'company,website,email,phone,industry,country\nAcme Solar,acmesolar.in,hello@acmesolar.in,+919876543210,Solar,India',
                  )
                }
              >
                Fill sample row
              </button>
            </div>

            <textarea
              rows={4}
              style={{ width: '100%', marginTop: 6 }}
              placeholder="company,website,email,phone,industry,country"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />

            <div className="crm-card-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={importing}
                onClick={() => void handleCsvImport()}
              >
                {importing ? 'Importing…' : 'Import leads'}
              </button>
            </div>
          </section>

          <section className="panel friendly-card">
            <h3 style={{ marginTop: 0 }}>Sync a Google Sheet</h3>
            <p className="muted" style={{ marginBottom: 12 }}>
              Share your Google Sheet as “Anyone with the link can view” and paste the link below to pull new leads anytime.
            </p>

            <Field label="Google Sheet share link">
              <input
                type="url"
                placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
              />
            </Field>

            <button
              type="button"
              className="btn btn-primary"
              disabled={savingSheet}
              onClick={() => void handleSaveSheet()}
            >
              {savingSheet ? 'Connecting…' : 'Connect Google Sheet'}
            </button>

            {sheetConns.length > 0 && (
              <div className="crm-list-stack" style={{ marginTop: 16 }}>
                {sheetConns.map((c) => (
                  <article key={c.id} className="task-card">
                    <div className="crm-card-row">
                      <strong>{c.name || 'Google Sheet'}</strong>
                      <Chip tone="success">Connected</Chip>
                    </div>
                    {c.targetUrl && <small className="muted">{c.targetUrl}</small>}
                    <div className="task-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === c.id}
                        onClick={() => void handleSync(c)}
                      >
                        {busyId === c.id ? 'Importing…' : 'Import new rows now'}
                      </button>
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
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
