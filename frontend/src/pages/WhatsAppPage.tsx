import { useEffect, useState } from 'react';
import { promptConfigure, SetupPromptCard } from '../components/ConfigGate';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, Field, PageHeader, Toggle } from '../components/ui';
import { navigate } from '../lib/router';
import {
  actOnWhatsApp,
  createWhatsAppDraft,
  createWhatsAppTemplate,
  deleteWhatsAppTemplate,
  getLeads,
  getSettings,
  getWhatsAppMessages,
  getWhatsAppQr,
  getWhatsAppStatus,
  getWhatsAppTemplates,
  logoutWhatsApp,
  optOutWhatsApp,
  putSettings,
  testWhatsApp,
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';

/** The session states that mean "paired" — the same words the WhatsApp
 *  service's own status check reads (core/whatsapp.py). */
const QR_CONNECTED_STATES = new Set(['ready', 'connected', 'authenticated']);

export function WhatsAppPage({ sub = '' }: { sub?: string }) {
  const [tab, setTab] = useState<'queue' | 'templates' | 'connection'>(
    sub === 'connection' ? 'connection' : sub === 'templates' ? 'templates' : 'queue',
  );

  useEffect(() => {
    if (sub === 'connection' || sub === 'templates' || sub === 'queue') {
      setTab(sub);
    } else if (!sub) {
      setTab('queue');
    }
  }, [sub]);
  const [version, setVersion] = useState(0);
  const [msgStatusFilter, setMsgStatusFilter] = useState<string>('');

  const [qrData, setQrData] = useState<string>('');
  const [qrLoading, setQrLoading] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testing, setTesting] = useState(false);
  const [testDeliveredTo, setTestDeliveredTo] = useState('');

  const [composeLeadId, setComposeLeadId] = useState('');
  const [composePhone, setComposePhone] = useState('');
  const [composeText, setComposeText] = useState('');
  const [queuing, setQueuing] = useState(false);

  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('followup');
  const [tplBody, setTplBody] = useState('');
  const [optOutInput, setOptOutInput] = useState('');

  const status = useAsync(() => getWhatsAppStatus(true), [version]);
  const settings = useAsync(() => getSettings(), [version]);
  const messages = useAsync(() => getWhatsAppMessages(msgStatusFilter), [version, msgStatusFilter]);
  const templates = useAsync(() => getWhatsAppTemplates(), [version]);
  const leads = useAsync(() => getLeads(), []);

  // Poll status every 3s while QR is on screen so pairing auto-detects immediately
  useEffect(() => {
    if (!qrData || status.data?.connected) return;
    let alive = true;
    const id = window.setInterval(async () => {
      try {
        const s = await getWhatsAppStatus(true);
        if (!alive) return;
        if (s.connected) {
          setQrData('');
          setVersion((v) => v + 1);
          toast.success(
            `WhatsApp connected successfully${s.phone ? ` (${s.phone})` : ''}!`,
          );
        }
      } catch {
        /* retry on next tick */
      }
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [qrData, status.data?.connected]);

  const toggleEnabled = async (enabled: boolean) => {
    if (!settings.data) return;
    const res = await putSettings({
      ...settings.data,
      whatsapp: { ...settings.data.whatsapp, enabled },
    });
    if (!res.ok) return toast.error(res.error);
    toast.success(enabled ? 'In-site OpenWA WhatsApp enabled.' : 'WhatsApp sending paused.');
    setVersion((v) => v + 1);
  };

  const loadQr = async () => {
    setQrLoading(true);
    try {
      const res = await getWhatsAppQr();
      // the QR payload carries the session state: already paired means there is
      // nothing to scan — say so instead of drawing an empty box
      if (typeof res.status === 'string' && QR_CONNECTED_STATES.has(res.status.toLowerCase())) {
        setQrData('');
        setVersion((v) => v + 1);
        toast.success('Your WhatsApp is already connected.');
        return;
      }
      if (res.error) toast.error(res.error);
      setQrData(res.qr || '');
    } catch {
      toast.error('In-site OpenWA container is not running yet.');
    } finally {
      setQrLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Disconnect this workspace WhatsApp session?')) return;
    const res = await logoutWhatsApp();
    if (!res.ok) return toast.error(res.error);
    toast.success(res.data.detail);
    setQrData('');
    setVersion((v) => v + 1);
  };

  const handleSendTest = async () => {
    if (!testPhone.trim()) return toast.error('Enter your phone number with country code.');
    setTesting(true);
    setTestDeliveredTo('');
    const res = await testWhatsApp(testPhone.trim());
    setTesting(false);
    if (!res.ok) return toast.error(res.error);
    const dest = res.data.to ?? testPhone.trim();
    setTestDeliveredTo(dest);
    toast.success(`Test WhatsApp sent to ${dest}.`);
    setVersion((v) => v + 1);
  };

  const handleCompose = async (approveNow: boolean) => {
    if (approveNow && (!settings.data?.whatsapp.enabled || !status.data?.connected)) {
      promptConfigure({
        title: !settings.data?.whatsapp.enabled
          ? 'WhatsApp sending is disabled'
          : 'WhatsApp is not paired via QR yet',
        description: 'Enable in-site OpenWA WhatsApp and scan the QR code from your phone before approving live outbound messages.',
        ctaLabel: 'Open WhatsApp setup →',
        onConfigure: () => navigate('whatsapp', 'connection'),
      });
      return;
    }
    const selectedLead = (leads.data ?? []).find((l) => String(l.id) === composeLeadId);
    const phone = composePhone.trim() || selectedLead?.contactPhone || '';
    if (!phone) return toast.error('Select a lead with a phone number or enter one.');
    if (!composeText.trim()) return toast.error('Write a message first.');
    setQueuing(true);
    const res = await createWhatsAppDraft({
      leadId: selectedLead ? Number(selectedLead.id) : null,
      company: selectedLead?.company,
      phone,
      text: composeText.trim(),
      approveNow,
    });
    setQueuing(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(approveNow ? 'Approved and queued in WhatsApp outbox.' : 'Saved as WhatsApp draft.');
    setComposeText('');
    setVersion((v) => v + 1);
  };

  const handleMsgAction = async (id: number, action: 'approve' | 'reject') => {
    if (action === 'approve' && (!settings.data?.whatsapp.enabled || !status.data?.connected)) {
      promptConfigure({
        title: !settings.data?.whatsapp.enabled
          ? 'Enable WhatsApp before approving'
          : 'Pair your WhatsApp QR session first',
        description: 'Open the WhatsApp Connection tab to turn on OpenWA and pair your phone so approved messages deliver immediately.',
        ctaLabel: 'Configure WhatsApp →',
        onConfigure: () => navigate('whatsapp', 'connection'),
      });
      return;
    }
    const res = await actOnWhatsApp(id, action);
    if (!res.ok) return toast.error(res.error);
    toast.success(action === 'approve' ? 'Queued for paced WhatsApp delivery.' : 'Message rejected.');
    setVersion((v) => v + 1);
  };

  const handleCreateTemplate = async () => {
    if (!tplName.trim() || !tplBody.trim()) return toast.error('Enter template name and body.');
    const res = await createWhatsAppTemplate({
      name: tplName.trim(),
      category: tplCategory,
      body: tplBody.trim(),
    });
    if (!res.ok) return toast.error(res.error);
    toast.success('WhatsApp template saved.');
    setTplName('');
    setTplBody('');
    setVersion((v) => v + 1);
  };

  const handleOptOut = async () => {
    if (!optOutInput.trim()) return;
    const res = await optOutWhatsApp({ phone: optOutInput.trim() });
    if (!res.ok) return toast.error(res.error);
    toast.success(`Suppressed ${res.data.phone} from all future WhatsApp messages.`);
    setOptOutInput('');
    setVersion((v) => v + 1);
  };

  const st = status.data;

  return (
    <div className="page">
      <PageHeader
        title="WhatsApp"
        subtitle="Connect your phone by scanning a QR code once. Nothing sends automatically—you review and approve every message before it goes out."
        actions={
          settings.data && (
            <div className="crm-inline-toggle">
              <span>Enable WhatsApp sending</span>
              <Toggle
                checked={settings.data.whatsapp.enabled}
                onChange={(next) => void toggleEnabled(next)}
                label="Enable WhatsApp sending"
              />
            </div>
          )
        }
      />

      {tab !== 'connection' && settings.data && (!settings.data.whatsapp.enabled || !st?.connected) && (
        <SetupPromptCard
          title={!settings.data.whatsapp.enabled ? 'WhatsApp outreach is turned off' : 'WhatsApp phone session is not paired yet'}
          description="Enable OpenWA and scan the QR code once to send and receive multi-channel WhatsApp messages."
          ctaLabel="Configure WhatsApp →"
          onConfigure={() => navigate('whatsapp', 'connection')}
        />
      )}

      {/* Live OpenWA Connection Banner */}
      <section className="panel crm-wa-banner">
        <div className="crm-card-row">
          <Chip tone={st?.connected ? 'success' : st?.reachable ? 'accent' : 'warn'}>
            {st?.connected
              ? `Connected · ${st.pushName || st.phone || 'Ready'}`
              : st?.reachable
                ? 'Ready to pair — click Pair QR below'
                : 'WhatsApp service offline (click-to-chat fallback active)'}
          </Chip>
          {st?.sessionName && <small className="muted">Session: {st.sessionName}</small>}
          {st && (
            <small className="muted">
              Sent today: {fmtNumber(st.sentToday)} / {fmtNumber(st.dailyCap)}
            </small>
          )}
        </div>
        <div className="crm-card-row">
          <button type="button" className="btn btn-sm" onClick={() => navigate('whatsapp', 'connection')}>
            Pair QR / Settings
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVersion((v) => v + 1)}>
            Refresh status
          </button>
        </div>
      </section>

      <nav className="subtabs" aria-label="WhatsApp sections">
        <button
          type="button"
          className={`subtab${tab === 'queue' ? ' active' : ''}`}
          onClick={() => setTab('queue')}
        >
          Compose & Queue ({fmtNumber(messages.data?.length ?? 0)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'templates' ? ' active' : ''}`}
          onClick={() => setTab('templates')}
        >
          Templates ({fmtNumber(templates.data?.length ?? 0)})
        </button>
        <button
          type="button"
          className={`subtab${tab === 'connection' ? ' active' : ''}`}
          onClick={() => setTab('connection')}
        >
          OpenWA Session & Safety
        </button>
      </nav>

      {tab === 'queue' && (
        <>
          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Compose WhatsApp message</h3>
            <div className="settings-grid">
              <Field label="Select lead">
                <select
                  value={composeLeadId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setComposeLeadId(id);
                    const found = (leads.data ?? []).find((l) => String(l.id) === id);
                    if (found?.contactPhone) setComposePhone(found.contactPhone);
                  }}
                >
                  <option value="">Choose lead or type phone manually…</option>
                  {(leads.data ?? []).slice(0, 120).map((l) => (
                    <option key={String(l.id)} value={String(l.id)}>
                      {l.company} {l.contactPhone ? `(${l.contactPhone})` : '(no phone)'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Phone number (with country code)">
                <input
                  type="text"
                  placeholder="+919876543210"
                  value={composePhone}
                  onChange={(e) => setComposePhone(e.target.value)}
                />
              </Field>
            </div>

            {(templates.data ?? []).length > 0 && (
              <div className="crm-tpl-pills">
                <small className="muted">Insert template:</small>
                {(templates.data ?? []).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const found = (leads.data ?? []).find((l) => String(l.id) === composeLeadId);
                      const filled = tpl.body
                        .replace(/\{\{company\}\}/g, found?.company || 'there')
                        .replace(/\{\{website\}\}/g, found?.website || 'your website')
                        .replace(/\{\{sender_name\}\}/g, settings.data?.company.name || 'our team');
                      setComposeText(filled);
                    }}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            )}

            <Field label="Message text">
              <textarea
                rows={3}
                placeholder="Write a concise, personal WhatsApp note…"
                value={composeText}
                onChange={(e) => setComposeText(e.target.value)}
              />
            </Field>
            <div className="crm-card-row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={queuing}
                onClick={() => void handleCompose(true)}
              >
                Approve & queue now
              </button>
              <button
                type="button"
                className="btn"
                disabled={queuing}
                onClick={() => void handleCompose(false)}
              >
                Save as draft
              </button>
            </div>
          </section>

          <section className="panel">
            <div className="crm-toolbar-row">
              <div className="crm-filter-pills">
                {(
                  [
                    ['', 'All'],
                    ['draft', 'Needs approval'],
                    ['queued', 'Queued'],
                    ['sent', 'Sent'],
                    ['received', 'Inbound replies'],
                    ['failed', 'Failed'],
                  ] as const
                ).map(([stKey, label]) => (
                  <button
                    key={stKey}
                    type="button"
                    className={`btn btn-sm${msgStatusFilter === stKey ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => setMsgStatusFilter(stKey)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {messages.loading && !messages.data ? (
              <Skeleton rows={3} height={60} />
            ) : messages.error ? (
              <LoadError message={messages.error} onRetry={messages.reload} />
            ) : !messages.data?.length ? (
              <EmptyState title="No WhatsApp messages here yet">
                Outbound sequence steps, manual drafts, and inbound OpenWA prospect replies appear here.
              </EmptyState>
            ) : (
              <div className="crm-list-stack">
                {messages.data.map((m) => (
                  <article key={m.id} className="task-card">
                    <div className="crm-card-row">
                      <strong>{m.company || m.toPhone}</strong>
                      <span className="muted">{m.toPhone}</span>
                      <Chip
                        tone={
                          m.status === 'sent' || m.status === 'received'
                            ? 'success'
                            : m.status === 'draft'
                              ? 'accent'
                              : m.status === 'failed'
                                ? 'warn'
                                : 'neutral'
                        }
                      >
                        {m.direction === 'inbound' ? 'Inbound reply' : m.status}
                      </Chip>
                      {(m.sentAt || m.scheduledFor) && (
                        <small className="muted">
                          {m.sentAt
                            ? `At ${fmtDateTime(m.sentAt)}`
                            : m.scheduledFor
                              ? `Scheduled ${fmtDateTime(m.scheduledFor)}`
                              : ''}
                        </small>
                      )}
                    </div>
                    <pre>{m.text}</pre>
                    {m.error && <small className="danger-text">{m.error}</small>}
                    <div className="task-actions">
                      {m.status === 'draft' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleMsgAction(m.id, 'approve')}
                          >
                            Approve & queue
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void handleMsgAction(m.id, 'reject')}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      <a
                        className="btn btn-sm"
                        href={m.waMeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open wa.me link
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'templates' && (
        <div className="crm-split-grid">
          <section className="panel">
            <h3 style={{ marginTop: 0 }}>New WhatsApp template</h3>
            <Field label="Template name">
              <input
                type="text"
                placeholder="e.g. Post-email quick ping"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
              />
            </Field>
            <Field label="Category">
              <select value={tplCategory} onChange={(e) => setTplCategory(e.target.value)}>
                <option value="intro">Intro</option>
                <option value="followup">Follow-up</option>
                <option value="meeting">Meeting</option>
              </select>
            </Field>
            <Field label="Body ({{company}}, {{website}}, {{sender_name}})">
              <textarea
                rows={4}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                placeholder="Hi {{company}} team, shared a quick idea by email…"
              />
            </Field>
            <button type="button" className="btn btn-primary" onClick={() => void handleCreateTemplate()}>
              Save template
            </button>
          </section>

          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Saved templates</h3>
            <div className="crm-list-stack">
              {(templates.data ?? []).map((tpl) => (
                <article key={tpl.id} className="task-card">
                  <div className="crm-card-row">
                    <strong>{tpl.name}</strong>
                    <Chip>{tpl.category}</Chip>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ marginLeft: 'auto' }}
                      onClick={async () => {
                        const r = await deleteWhatsAppTemplate(tpl.id);
                        if (!r.ok) return toast.error(r.error);
                        setVersion((v) => v + 1);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                  <pre>{tpl.body}</pre>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'connection' && (
        <div className="crm-split-grid">
          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Pair your WhatsApp via In-Site OpenWA</h3>
            <p className="panel-note">
              OpenWA runs internally inside the WarmPulse stack (`openwa:2785`) with an isolated session (`{st?.sessionName || 'wp-ws'}`) for your workspace—no external domain or third-party per-message fee.
            </p>

            {st?.connected && (
              <div
                role="status"
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'rgba(22, 163, 74, 0.12)',
                  border: '1px solid rgba(22, 163, 74, 0.35)',
                  marginBottom: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div className="crm-card-row">
                  <span className="dot dot-success" />
                  <strong style={{ color: 'var(--success-ink, #15803d)' }}>
                    WhatsApp Connected Successfully
                  </strong>
                  <Chip tone="success">Live</Chip>
                </div>
                <small className="muted">
                  {st.phone ? `Number: ${st.phone}` : 'Paired device active'}
                  {st.pushName ? ` · Account: ${st.pushName}` : ''}
                  {st.sessionName ? ` · Session: ${st.sessionName}` : ''}
                </small>
              </div>
            )}

            <div className="crm-card-row" style={{ marginBottom: 14 }}>
              {!st?.connected && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={qrLoading}
                  onClick={() => void loadQr()}
                >
                  {qrLoading ? 'Generating QR…' : 'Show pairing QR code'}
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => setVersion((v) => v + 1)}
              >
                Refresh status
              </button>
              {st?.connected && (
                <button type="button" className="btn btn-ghost" onClick={() => void handleDisconnect()}>
                  Disconnect session
                </button>
              )}
            </div>

            {qrData && !st?.connected && (
              <div className="crm-qr-box">
                {qrData.startsWith('data:image') ? (
                  <img src={qrData} alt="Scan with WhatsApp Linked Devices" width={220} height={220} />
                ) : (
                  <code>{qrData}</code>
                )}
                <small className="muted">
                  Open WhatsApp on your phone → Linked Devices → Link a Device (auto-detects connection)
                </small>
              </div>
            )}

            <div style={{ marginTop: 18 }}>
              <Field label="Send a live test message to your phone">
                <div className="crm-card-row">
                  <input
                    type="text"
                    placeholder="+919876543210"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={testing}
                    onClick={() => void handleSendTest()}
                  >
                    {testing ? 'Sending…' : 'Send test'}
                  </button>
                </div>
              </Field>
              {testDeliveredTo && (
                <small style={{ color: 'var(--success-ink, #15803d)', fontWeight: 600, display: 'block', marginTop: 6 }}>
                  ✓ Test WhatsApp message delivered to {testDeliveredTo}.
                </small>
              )}
            </div>
          </section>

          <section className="panel">
            <h3 style={{ marginTop: 0 }}>Safety & opt-out suppression</h3>
            <p className="panel-note">
              Approved messages send only during your workspace business window with 60–240 second human-like spacing. Anyone replying <strong>STOP</strong> is suppressed automatically.
            </p>
            <Field label="Suppress a phone number manually">
              <div className="crm-card-row">
                <input
                  type="text"
                  placeholder="+919876543210"
                  value={optOutInput}
                  onChange={(e) => setOptOutInput(e.target.value)}
                />
                <button type="button" className="btn" onClick={() => void handleOptOut()}>
                  Block number
                </button>
              </div>
            </Field>
          </section>
        </div>
      )}
    </div>
  );
}
